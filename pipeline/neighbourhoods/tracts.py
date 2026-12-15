"""Whole 2021 Census tracts and block-level access, see docs/neighbourhoods/tracts.md."""
from __future__ import annotations

import csv
import io
import json
import re
import zipfile
from collections import defaultdict

import shapely
from pyproj import Transformer
from shapely.geometry import mapping, shape

from common.fetch import fetch, meta_for
from common.statcan import LICENCE, table_url
from geo.connectivity import aggregate, archive, records
from neighbourhoods import tract_context
from neighbourhoods.victoria import cell, definition, ratio, source_record

CARTO = "https://geo.statcan.gc.ca/geo_wa/rest/services/2021/Cartographic_boundary_files/MapServer"
PMD = "https://www150.statcan.gc.ca/n1/pub/17-26-0002/2023001/csv/pmd-eng.zip"
POP = "https://www150.statcan.gc.ca/n1/tbl/csv/98100014-eng.zip"
ODHF = "https://www150.statcan.gc.ca/n1/en/pub/13-26-0001/2020001/ODHF_v1.1.zip"
TO_WGS = Transformer.from_crs(3347, 4326, always_xy=True).transform
TO_LAMBERT = Transformer.from_crs(4326, 3347, always_xy=True).transform
# PMD uses a different catchment and travel mode for health care.
ACCESS = {
    "carFree": ("Car-free errands", ("grocery", "pharma", "transit"),
                "a grocery store, a pharmacy and morning transit, each within a 1 km walk"),
    "transitAccess": ("Morning transit", ("transit",), "a 7–10 am transit trip within a 1 km walk"),
    "grocery": ("Grocery stores", ("grocery",), "a grocery store within a 1 km walk"),
    "pharmacy": ("Pharmacies", ("pharma",), "a pharmacy within a 1 km walk"),
    "childcareAccess": ("Child care", ("childcare",), "a child care facility within a 1.5 km walk"),
    "primarySchool": ("Primary schools", ("educpri",), "a primary school within a 1.5 km walk"),
    "secondarySchool": ("Secondary schools", ("educsec",), "a secondary school within a 1.5 km walk"),
    "parkAccess": ("Neighbourhood parks", ("parks",), "a park within a 1 km walk"),
    "libraryAccess": ("Libraries", ("lib",), "a library within a 1.5 km walk"),
    "healthAccess": ("Health care", ("health",), "a health facility within a 3 km drive"),
}
# These tracts include parts of other municipalities. Keep their counts out of this city.
CROSSING = {"st-johns": {"0010171.00", "0010201.00", "0010200.01", "0010100.03"}}


def layer(paths, number, field, **query):
    path = fetch(f"{CARTO}/{number}/query", params={**query, "outFields": f"{field},DGUID", "outSR": 3347, "f": "geojson"})
    paths.append(path)
    result = json.loads(path.read_text())
    if (result.get("exceededTransferLimit") or not result.get("features")
            or result.get("crs", {}).get("properties", {}).get("name") != "EPSG:3347"):
        raise ValueError(f"Incomplete or unprojected Census layer {number}")
    geoms = {}
    for feat in result["features"]:
        p = feat["properties"]
        code = p[field]
        if code in geoms or not p["DGUID"].startswith("2021") or not p["DGUID"].endswith(code):
            raise ValueError(f"Duplicate or mismatched {field} {code}")
        geom = shapely.make_valid(shape(feat["geometry"]))
        if geom.is_empty or geom.geom_type not in ("Polygon", "MultiPolygon"):
            raise ValueError(f"Unexpected {field} geometry: {code}")
        geoms[code] = geom
    return geoms


def extent_fraction(geom, boundary):
    if boundary.covers(geom):
        return 1
    if not boundary.intersects(geom):
        return 0
    return boundary.intersection(geom).area / geom.area


def assign_areas(tracts, areas, wanted, crossing):
    """A representative point finds a candidate, then the whole DA must be covered."""
    index = shapely.STRtree(list(tracts.values()))
    ids = list(tracts)
    matched = {}
    for code in wanted:
        area = areas[code]
        hits = index.query(area.representative_point(), predicate="within")
        if len(hits) != 1 or extent_fraction(area, tracts[ids[hits[0]]]) < .9999:
            raise ValueError(f"Ambiguous dissemination area {code}")
        tract = ids[hits[0]]
        if tract not in crossing:
            matched[code] = tract
    return matched


def geography(city, wanted, population):
    paths = []
    boundary, = layer(paths, 9, "CSDUID", where=f"CSDUID LIKE '{city['csd']}%'").values()
    areas = layer(paths, 12, "DAUID", where=f"DAUID LIKE '{city['csd'][:4]}%'")
    census = layer(paths, 11, "CTUID", where=f"CTUID LIKE '{city['cma']}%'")
    shapely.prepare(boundary)
    tracts, crossing = {}, set()
    for code, geom in census.items():
        share = extent_fraction(geom, boundary)
        if .0001 < share < .9999:
            crossing.add(code)
        if share > .0001 and population[code][0]:
            tracts[code] = geom
    if crossing != CROSSING.get(city["id"], set()) or len(tracts) - len(crossing) != city["areas"]:
        raise ValueError(f"Review municipal boundary changes for {city['name']}")
    assigned = assign_areas(tracts, areas, wanted, crossing)
    for code in crossing:
        del tracts[code]
    if set(assigned.values()) != tracts.keys():
        raise ValueError("Missing inhabited tracts")
    envelope = ",".join(f"{v:.2f}" for v in boundary.bounds)
    fsas = layer(paths, 14, "CFSAUID", geometry=envelope, geometryType="esriGeometryEnvelope", inSR=3347)
    return tracts, assigned, fsas, paths


def census_counts(path, selected):
    rows = records(path, "98100014.csv")
    header = next(rows)
    occupied = header.index("Population and dwelling counts (13): Private dwellings occupied by usual residents, 2021 [5]")
    pop = header.index("Population and dwelling counts (13): Population, 2021 [1]")
    counts = {}
    for row in rows:
        if len(row) < 3 or not row[2].startswith("2021S0507"):
            continue
        code = row[1]
        # Suppressed rows outside the included municipalities do not affect
        # coverage. Looking up a suppressed in-scope tract must fail.
        if code[:3] not in selected or row[pop+1] == ".." or row[occupied+1] == "..":
            continue
        if (row[0] != "2021" or row[2] != "2021S0507" + code or code in counts or row[pop+1]
                or row[occupied+1] or not re.fullmatch(r"\d{7}\.\d{2}", code)):
            raise ValueError(f"Review 2021 population and dwelling count for {code}")
        counts[code] = (int(row[pop]), int(row[occupied]))
    return counts


def pmd_rows(archive_path, cities):
    groups = {city["csd"]: [] for city in cities}
    seen = set()
    with zipfile.ZipFile(archive_path) as z, z.open("pmd-eng/PMD-en.csv") as stream:
        for row in csv.DictReader(io.TextIOWrapper(stream, encoding="cp1252")):
            if row["CSDUID"] not in groups:
                continue
            if row["DBUID"] in seen or not row["DBUID"].startswith(row["DAUID"]):
                raise ValueError("Duplicate or unlinked dissemination block")
            seen.add(row["DBUID"])
            groups[row["CSDUID"]].append(row)
    for city in cities:
        blocks = groups[city["csd"]]
        if (not blocks or any(r["CSDNAME"] != city["name"] or r["CMAUID"].zfill(3) != city["cma"] for r in blocks)
                or {float(r["CSDPOP"]) for r in blocks} != {sum(float(r["DBPOP"]) for r in blocks)}):
            raise ValueError(f"Unverified PMD municipal coverage for {city['name']}")
    return groups


def prox(raw):
    # In the corrected 2021 PMD there are no suppressed indices. A missing
    # index (..) denotes no mapped destination within that threshold.
    if raw == "..":
        return False
    if not 0 <= float(raw) <= 1:
        raise ValueError("Invalid PMD proximity index")
    return True


def accessibility(blocks, expected):
    matched = dict.fromkeys(ACCESS, 0)
    total = 0
    for block in blocks:
        pop = float(block["DBPOP"])
        if not pop.is_integer() or pop < 0:
            raise ValueError("Invalid block population")
        total += pop
        nearby = {key: prox(block["prox_idx_" + key]) for _, fields, _ in ACCESS.values() for key in fields}
        for key, (_, fields, _) in ACCESS.items():
            if all(nearby[k] for k in fields):
                matched[key] += pop
    if expected <= 0 or total != expected:
        raise ValueError(f"Unverified tract population: {total} vs {expected}")
    return {key: cell(ratio(value, expected)) for key, value in matched.items()}


def hospitals(path):
    with zipfile.ZipFile(path) as z, z.open("ODHF_v1.1/odhf_v1.1.csv") as stream:
        for row in csv.DictReader(io.TextIOWrapper(stream, encoding="cp1252")):
            if row["odhf_facility_type"] == "Hospitals" and row["longitude"] and row["latitude"]:
                x, y = TO_LAMBERT(float(row["longitude"]), float(row["latitude"]))
                yield (shapely.Point(x, y), row["facility_name"])


def broadband(cities, mapping, population):
    phh = archive("PHH_2021_CSV.zip", "6bf9b215bf16d6cc9875d0a8d09856088461af9d1d0c79f3766d553f2f00d1c2")
    speeds = archive("NBD_PHH_Speeds.zip", "ec488f39f9adecbf69d00fd7d042646b24473889869581b1264bd0582c8afa55")
    totals = {code: [0., 0., 0.] for code in set(mapping.values())}
    for province in sorted({city["province"] for city in cities}):
        aggregate(records(phh, f"PHH_2021_CSV/PHH-{province}.csv"),
                  records(speeds, f"PHH_Speeds_Current-PHH_Vitesses_Actuelles_{province}.csv"), mapping, totals)
    for code, (occupied, _, _) in totals.items():
        if abs(occupied - population[code][1]) > .001:
            raise ValueError(f"Review broadband weights for {code}: {occupied} vs {population[code][1]}")
    return totals, phh, speeds


def sources(city, paths, pop, access, hospital, phh, speeds):
    sources = [
        source_record(f"tract-boundaries-2021-{city['id']}", f"{city['name']} · Census boundaries and postal prefixes", "Statistics Canada",
                      CARTO, CARTO + "/11", paths, "2021", licence=LICENCE,
                      transformations=["Use unsimplified municipal, tract, dissemination area and census forward sortation area polygons in EPSG:3347. Simplify only the display map."],
                      notes=["Searchable postal prefixes describe approximate overlaps from the 2021 Census. A prefix can cover several tracts."]),
        source_record("tract-counts-2021", "Population and dwelling counts by census tract", "Statistics Canada",
                      table_url("98-10-0014-01"), POP, [pop], "2021", licence=LICENCE, release="2022-02-09",
                      transformations=["Join 2021 tract identifiers. Retain inhabited whole tracts inside each municipality."]),
        source_record("tract-proximity-2021", "Proximity Measures Database", "Statistics Canada",
                      "https://www150.statcan.gc.ca/n1/pub/17-26-0002/172600022023001-eng.htm",
                      PMD, [access], "2021", licence=LICENCE, release="2023-08-22",
                      notes=["The corrected release has no suppressed indices. A missing index means the model found no destination within range. Transit and park feeds may be incomplete."],
                      transformations=["Match whole dissemination areas to tracts. Weight blocks with a reported proximity index by population. Check every included population against the 2021 Census."]),
        source_record("tract-hospitals-2020", "Open Database of Healthcare Facilities, version 1.1", "Statistics Canada",
                      "https://www.statcan.gc.ca/en/lode/databases/odhf", ODHF, [hospital], "2019–2020", release="2020-08-06",
                      licence="Open Government Licence – Canada", transformations=["Select geocoded hospital records strictly inside the tract."],
                      notes=["Contains information licensed under the Open Government Licence – Canada. Coverage and geocoding vary across provinces."]),
        source_record("tract-dwellings-2021", "Modelled distribution of occupied private dwellings", "ISED Canada",
                      "https://open.canada.ca/data/en/dataset/b3a1d603-19ca-466c-ae95-b5185e56addf",
                      meta_for(phh)["url"], [phh], "2021", licence="Open Government Licence – Canada",
                      transformations=["Join modelled points by PHH_ID to the current broadband layer and DBUID to 2021 census blocks."]),
        source_record("tract-broadband", "National Broadband Data", "ISED Canada and CRTC",
                      "https://open.canada.ca/data/en/dataset/00a331db-121b-445d-b119-35dbbe3eedd9",
                      meta_for(speeds)["url"], [speeds], "May 2026 release", release="2026-05-28",
                      licence="Open Government Licence – Canada",
                      notes=["No single observation date is available across providers."],
                      transformations=["Weight the Current 50/10 flags by modelled 2021 dwellings. Check total weight against occupied private dwellings per tract."]),
    ]
    for source in sources:
        if source["id"] == "tract-proximity-2021":
            source["attribution"] = "Adapted from Statistics Canada, Proximity Measures Database, 2021. Statistics Canada does not endorse this product."
        elif source["id"] == "tract-hospitals-2020":
            source["attribution"] = "Adapted from Statistics Canada, Open Database of Healthcare Facilities, version 1.1."
        elif source["id"] in ("tract-dwellings-2021", "tract-broadband"):
            source["attribution"] = "Contains information licensed under the Open Government Licence – Canada."
    return sources


def definitions(city):
    scope = f"Whole populated 2021 census tracts in {city['name']}."
    data = {
        key: definition(label, "percent", "tract-proximity-2021",
                        f"Share of residents in blocks with {detail}. Distances run between modelled block locations. Coverage varies by provider.",
                        scope) for key, (label, _, detail) in ACCESS.items()
    }
    data.update(
        population=definition("Population", "persons", "tract-counts-2021", "All residents, including those in collective dwellings.", scope),
        occupiedDwellings=definition("Occupied private dwellings", "count", "tract-counts-2021", "Occupied by usual residents in the 2021 Census.", scope),
        hospitals=definition("Mapped hospitals", "count", "tract-hospitals-2020",
                             "Hospital records inside the boundary. The inventory may miss sites and does not establish emergency care or current availability.", scope, "2019–2020"),
    )
    for key, label in (("broadband", "Wired or fixed wireless"), ("wired", "Wired internet")):
        data[key] = definition(label, "percent", "tract-broadband",
                               "Estimated share of occupied homes with advertised speeds of at least 50 Mbps down and 10 Mbps up. Wired service counts in both figures. Check your address.",
                               scope, "May 2026 release")
    return data


def display_polygons(tracts):
    # Shared edges are simplified together, then rewound for D3.
    geoms = shapely.coverage_simplify(list(tracts.values()), 12)
    for code, polygon in zip(tracts, geoms, strict=True):
        display = shapely.transform(polygon, TO_WGS, interleaved=False)
        display = shapely.orient_polygons(shapely.set_precision(display, 0.00001), exterior_cw=True)
        if display.is_empty or not display.is_valid:
            raise ValueError(f"Invalid display polygon for {code}")
        yield code, mapping(display)


def build(cities):
    pop, access, hospital = (fetch(url) for url in (POP, PMD, ODHF))
    population = census_counts(pop, {city["cma"] for city in cities})
    groups = pmd_rows(access, cities)
    hospitals_by_point = list(hospitals(hospital))
    fire_index, fire_source = tract_context.wildfires()
    hospital_index = shapely.STRtree([p for p, _ in hospitals_by_point])
    mapping_by_block, by_tract, maps = {}, defaultdict(list), {}
    for city in cities:
        blocks = groups[city["csd"]]
        geo = geography(city, {b["DAUID"] for b in blocks if float(b["DBPOP"]) > 0}, population)
        maps[city["id"]] = geo
        for block in blocks:
            if code := geo[1].get(block["DAUID"]):
                mapping_by_block[block["DBUID"]] = code
                by_tract[code].append(block)
    speeds, weights_path, speeds_path = broadband(cities, mapping_by_block, population)
    for city in cities:
        key = city["id"]
        tracts, _, fsas, paths = maps[key]
        fs_index = shapely.STRtree(list(fsas.values()))
        fs_codes = list(fsas)
        items = sources(city, paths, pop, access, hospital, weights_path, speeds_path)
        defs = definitions(city)
        records_by_id = {}
        for code, geometry in display_polygons(tracts):
            polygon = tracts[code]
            ratios = [(polygon.intersection(fsas[fs_codes[i]]).area / polygon.area, fs_codes[i])
                      for i in fs_index.query(polygon, predicate="intersects")]
            prefixes = [p for v, p in sorted(ratios, reverse=True) if v >= .05]
            locator = " · " + " / ".join(prefixes[:2]) if prefixes else ""
            people, occupied = population[code]
            metrics = accessibility(by_tract[code], people)
            names = sorted(hospitals_by_point[i][1] for i in hospital_index.query(polygon, predicate="contains"))
            total, combined, wired = speeds[code]
            metrics.update(population=cell(people), occupiedDwellings=cell(occupied), hospitals=cell(len(names)),
                           broadband=cell(ratio(combined, total, decimals=2)), wired=cell(ratio(wired, total, decimals=2)))
            records_by_id[code] = {
                "id": "ct-" + code.replace(".", "-"), "name": f"Tract {code}{locator}",
                "geometry": geometry, "metrics": metrics, "parks": [], "stations": [],
                "quality": {"censusDguid": "2021S0507" + code, "postalPrefixes": " ".join(prefixes)},
                "amenities": [{"name": name, "category": "Hospital · 2019–2020", "sourceId": "tract-hospitals-2020"} for name in names],
            }
        tract_context.fire_context(fire_index, fire_source, tracts, records_by_id, defs, items)
        if key == "montreal":
            tract_context.montreal(tracts, records_by_id, defs, items)
        if key == "surrey":
            tract_context.floodplain(tracts, records_by_id, defs, items)
        note = (f"The map shows {len(tracts)} populated 2021 census tracts in {city['name']}. "
                "These are statistical areas. Postal prefixes show approximate overlap. "
                "Transit and park data may miss services.")
        if key == "st-johns":
            note += " Four tracts crossing the city boundary are excluded, leaving 103,903 of 110,525 residents covered."
        if key == "brampton":
            note += " Few Brampton blocks have recorded transit access. Check routes with the operator before comparing areas."
        if key == "montreal":
            note += " Seven tracts without residents are excluded."
        yield {
            "schemaVersion": 1, "placeId": key, "cityName": city["name"], "areaType": "census tract",
            "boundarySourceId": items[0]["id"], "boundaryVintage": "2021",
            "boundaryNote": f"Census subdivision {city['csd']}. Each postal prefix shown overlaps at least 5% of the tract by area.",
            "coverageNote": note, "definitions": defs, "sources": items,
            "neighbourhoods": [records_by_id[k] for k in sorted(records_by_id)], "stations": [],
            "links": {"profiles": table_url("98-10-0014-01")},
        }
