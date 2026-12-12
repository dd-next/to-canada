"""Ottawa Neighbourhood Study map. Access binds users to https://ons-sqo.ca/ons-terms-of-use/."""
import json
from math import isclose, isfinite

from shapely import orient_polygons
from shapely.geometry import Polygon, mapping

from common.fetch import fetch, meta_for

API = "https://ons-sqo.ca/wp-json/ons/v1/get-data/"
MAP = "https://ons-sqo.ca/maps/"
TERMS = "https://ons-sqo.ca/ons-terms-of-use/"
BOUNDARY = "ottawa-ons-map"
# The 2021 ONS map skips 3096. Column 0 is the aggregate.
IDS = {str(i) for i in range(3001, 3118)} - {"3096"}
PEOPLE = "ottawa-ons-people-2021"
HOUSING = "ottawa-ons-housing-2021"
RELEASES = {PEOPLE: ("January 3, 2024", "2024-01-03"), HOUSING: ("January 29, 2024", "2024-01-29")}
# ONS polygon attribute, release, label, unit, interpretation.
METRICS = {
    "population": ("pop2021_total", PEOPLE, "Population", "persons", "People counted in this study area."),
    "livingAlone": ("census_general_percent_of_pop_living_alone", PEOPLE, "Residents living alone", "percent",
                    "Share of people who live alone. The denominator is people, not households."),
    "immigrants": ("census_general_percent_of_pop_that_are_immigrants", PEOPLE, "Immigrants", "percent",
                   "Residents who have ever held Canadian permanent resident status."),
    "recentImmigrants": ("census_general_percent_of_pop_that_are_recent_immigrants_arr_2016_2021", PEOPLE,
                         "Recent immigrants", "percent", "Share of residents who immigrated between 2016 and Census Day in 2021."),
    "renters": ("census_general_percent_of_renter_households", HOUSING, "Renter households", "percent",
                "Share of households renting their private dwelling."),
    "tenantShelter": ("census_general_median_monthly_shelter_costs_for_rented_dwellings", HOUSING,
                      "Median tenant shelter cost", "CAD_month", "Existing tenants’ rent and applicable utilities in 2021. Current asking rents may differ."),
    "rentBurden": ("census_general_percent_of_tenant_households_spending_30_percent_or_more_of_its_income_on_shelter_costs",
                   HOUSING, "Tenants spending 30% or more on shelter", "percent",
                   "Share of assessed renter households spending at least 30% of income on shelter."),
    "subsidizedRent": ("census_general_percent_of_tenant_households_in_subsidized_housing", HOUSING,
                       "Tenants in subsidized housing", "percent", "Share of renter households receiving a housing subsidy, including rent geared to income."),
    "crowding": ("census_general_percent_households_not_suitable_overcrowded", HOUSING, "Overcrowded homes", "percent",
                 "Share of households with fewer bedrooms than required by the National Occupancy Standard."),
    "transit": ("census_general_percent_of_workers_age_15_who_commute_by_public_transit", PEOPLE,
                "Public transit to work", "percent", "Main mode among commuters aged 15+ with a usual or no fixed workplace during the pandemic."),
    "longCommute": ("census_general_percent_of_workers_who_commute_for_60_minutes_and_over", PEOPLE,
                    "Commute of an hour or more", "percent", "Share of commuters aged 15+ travelling at least 60 minutes one way during the pandemic."),
}


def unique_row(table, column, attribute):
    matches = [row for row in table["rows"] if row[column] == attribute]
    if len(matches) != 1 or len(matches[0]) != len(table["columns"]):
        raise ValueError(f"Missing, duplicate or truncated ONS row: {attribute}")
    return dict(zip(table["columns"], matches[0], strict=True))


def census(layers, data):
    columns = data["columns"]
    if columns[:2] != ["id", "0"] or len(columns) != len(IDS) + 2 or set(columns[2:]) != IDS:
        raise ValueError("Unexpected ONS census geography")
    metrics = {i: {} for i in IDS}
    for key, (attribute, release, _, unit, _) in METRICS.items():
        layer = unique_row(layers, layers["columns"].index("Polygon attribute"), attribute)
        if (layer["Date represented"] not in {"May 11, 2021", "11-May-21"}
                or layer["Date published"] != RELEASES[release][0]
                or not layer["Source"].startswith("2021 Statistics Canada Census of Population")):
            raise ValueError(f"Recheck ONS vintage: {attribute}")
        values = unique_row(data, 0, attribute)
        for i in IDS:
            raw = values[i]
            if raw == "NA":
                metrics[i][key] = {"value": None, "missingReason": "Ottawa Neighbourhood Study reports no data for this area."}
                continue
            value = int(raw) if unit == "persons" else float(raw)
            if not isfinite(value) or value < 0 or (unit == "percent" and value > 100):
                raise ValueError(f"Invalid ONS value: {i} {attribute}")
            metrics[i][key] = {"value": value}
    return metrics


def areas(table, metrics):
    rows = []
    for values in table["rows"]:
        record = dict(zip(table["columns"], values, strict=True))
        i = record["ONS_ID"]
        if i not in metrics:
            raise ValueError(f"Unknown ONS polygon: {i}")
        points = record["geometry"]["latLngs"]
        polygon = Polygon([(p["lng"], p["lat"]) for p in points])
        # Three ONS rings touch themselves. Preserve polygon parts and discard zero-width lines.
        fixed = polygon if polygon.is_valid else polygon.buffer(0)
        if fixed.is_empty or not fixed.is_valid or not isclose(fixed.area, polygon.area):
            raise ValueError(f"Inspect ONS geometry: {i}")
        rows.append({"id": i, "name": record["name"], "metrics": metrics[i],
                     "geometry": mapping(orient_polygons(fixed, exterior_cw=True)), "parks": [], "stations": []})
    if len(rows) != len(IDS) or {row["id"] for row in rows} != IDS:
        raise ValueError("Incomplete or duplicate ONS map geography")
    return rows


def source(key, title, retrieved, tab):
    credit = (f"Ottawa Neighbourhood Study, https://ons-sqo.ca/ accessed {retrieved[:10]}. "
              f"These datasets are publicly available from ONS-SQO. By accessing them you agree to the ONS Terms of Use at {TERMS}")
    result = {"id": key, "title": title, "url": MAP, "downloadUrl": API + tab,
              "publisher": "Ottawa Neighbourhood Study", "retrievedAt": retrieved,
              "licence": "ONS Terms of Use " + TERMS, "attribution": credit, "status": "ok",
              "referencePeriod": "ONS map accessed " + retrieved[:10],
              "transformations": ["Match map areas to Census columns by ONS_ID. Retain published gaps."],
              "notes": ["Study areas can combine several communities. Map boundaries are approximate."]}
    if key in RELEASES:
        result.update(referencePeriod="2021", releaseDate=RELEASES[key][1])
        result["notes"].append("Statistics Canada, 2021 Census of Population via the Ottawa Community Data Consortium. "
                               "For ONS definitions and publication dates see " + API + "layers")
    return result


def build():
    paths = {tab: fetch(API + tab) for tab in ("neighbourhoods", "layers", "data")}
    tables = {key: json.loads(path.read_text()) for key, path in paths.items()}
    metrics = census(tables["layers"], tables["data"])
    rows = areas(tables["neighbourhoods"], metrics)
    retrieved = meta_for(paths["data"])["retrievedAt"]
    sources = [source(BOUNDARY, "Ottawa Neighbourhood Study map areas", meta_for(paths["neighbourhoods"])["retrievedAt"], "neighbourhoods"),
               source(PEOPLE, "Ottawa neighbourhoods · population and commuting", retrieved, "data"),
               source(HOUSING, "Ottawa neighbourhoods · housing", retrieved, "data")]
    return {
        "schemaVersion": 1, "placeId": "ottawa", "cityName": "Ottawa", "boundarySourceId": BOUNDARY,
        "boundaryVintage": sources[0]["referencePeriod"],
        "boundaryNote": "Ottawa Neighbourhood Study areas within Ottawa. Boundaries come from the study map for these figures. No separate boundary date is stated.",
        "coverageNote": "The 2021 Census covers fewer areas for some measures. Missing values are unavailable. This map excludes Gatineau and the wider metropolitan region.",
        "definitions": {key: {"sourceId": release, "period": "2021", "label": label, "unit": unit, "note": note}
                        for key, (_, release, label, unit, note) in METRICS.items()},
        "sources": sources, "neighbourhoods": rows, "stations": [],
        "links": {"hoodmaps": "https://hoodmaps.com/ottawa-neighborhood-map",
                  "reddit": "https://www.reddit.com/r/ottawa/", "profiles": MAP},
    }
