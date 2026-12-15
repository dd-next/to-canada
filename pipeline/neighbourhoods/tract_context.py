"""Dated environmental and road-safety layers on original census polygons."""
import csv
from collections import Counter

import shapely
from pyproj import Transformer
from shapely.geometry import shape

from common.fetch import fetch, meta_for
from geo.connectivity import records
from neighbourhoods.victoria import arcgis_layer, cell, definition, source_record

NFDB = "https://cwfis.cfs.nrcan.gc.ca/downloads/nfdb/fire_pnt/current_version/NFDB_point_txt.zip"
FLOOD = "https://services5.arcgis.com/YRpe0VKTJytZSSIB/arcgis/rest/services/Drainage%20200%20Yr%20Flood%20Plain/FeatureServer/0"
AIR = "https://donnees.montreal.ca/dataset/24d31955-5590-47b9-a6f4-ffdac36429ba/resource/9c14b823-f008-4afe-89f8-d016370891fe/download/2025-datespostes-jours-de-mqa.csv"
SITES = "https://donnees.montreal.ca/dataset/ae01f7f3-4d69-404a-9be1-74abfdc96571/resource/29db5545-89a4-4e4a-9e95-05aa6dc2fd80/download/liste-des-stations_do_rev_2026-05-22.csv"
ROADS = "https://donnees.montreal.ca/fr/dataset/cd722e22-376b-4b89-9bc2-7c7ab317ef6b/resource/05deae93-d9fc-4acb-9779-e0942b5e962f/download/collisions_routieres.csv"
TO_LAMBERT = Transformer.from_crs(4326, 3347, always_xy=True).transform


def wildfires():
    path = fetch(NFDB)
    rows = records(path, "NFDB_point_20260811.txt")
    fields = next(rows)
    key, year, lon, lat, prescribed, kind = [fields.index(s) for s in (
        "NFDBFIREID", "YEAR", "LONGITUDE", "LATITUDE", "PRESCRIBED", "FIRE_TYPE")]
    events = set()
    for row in rows:
        if ("2016" <= row[year] <= "2025" and row[prescribed].strip() in ("", "0", "No")
                and not row[kind].startswith("Req") and row[lon] and row[lat]):
            events.add((row[key], row[year], float(row[lon]), float(row[lat])))
    if len(events) < 40000:
        raise ValueError("Review fire database coverage")
    index = shapely.STRtree([shapely.Point(lon, lat) for _, _, lon, lat in events])
    source = source_record("tract-fire-history", "Canadian National Fire Database · agency fire points",
                           "Natural Resources Canada, Canadian Forest Service",
                           "https://cwfis.cfs.nrcan.gc.ca/en/catalogue/results/7355c08f-1590-41cc-a751-8856afaa5959",
                           NFDB, [path], "2016–2025", release="2026-08-20",
                           licence="Canadian National Fire Database terms for mapping, analysis, research, evaluation and display.",
                           notes=["Agencies contribute approximate locations. Completeness varies by year and jurisdiction."],
                           transformations=["Exclude prescribed burns flagged by agencies and requests for assistance. Deduplicate identical identifiers, years and coordinates. Count records within 5 km of each polygon using its local UTM zone."])
    source["attribution"] = ("Canadian Forest Service. 2025. Canadian National Fire Database – Agency Fire Data. "
                             "Natural Resources Canada, Canadian Forest Service, Northern Forestry Centre, Edmonton, Alberta. https://cwfis.cfs.nrcan.gc.ca.")
    return index, source


def fire_context(index, source, tracts, rows, defs, sources):
    city = shapely.transform(shapely.box(*shapely.total_bounds(list(tracts.values()))),
                             Transformer.from_crs(3347, 4326, always_xy=True).transform, interleaved=False)
    utm = 32601 + int((city.centroid.x + 180) // 6)
    project = Transformer.from_crs(4326, utm, always_xy=True).transform
    convert = Transformer.from_crs(3347, utm, always_xy=True).transform
    # A broad pre-filter only. Measure final distances in the local projected CRS.
    points = index.geometries.take(index.query(city.buffer(.2)))
    tree = shapely.STRtree(shapely.transform(points, project, interleaved=False))
    counts = {code: len(tree.query(shapely.transform(geom, convert, interleaved=False), predicate="dwithin", distance=5000))
              for code, geom in tracts.items()}
    if not any(counts.values()):
        return
    sources.append(source)
    defs["fires"] = definition("Fire records within 5 km", "count", source["id"],
                               "Historical agency reports inside or within 5 km of the tract. Larger areas can include more reports. Zero means no matches. These counts cannot predict wildfire risk.",
                               "Approximate fire points from Natural Resources Canada. A report may appear in several areas.", "2016–2025")
    for code, count in counts.items():
        rows[code]["metrics"]["fires"] = cell(count)


def floodplain(tracts, rows, defs, sources):
    features, source = arcgis_layer(FLOOD, "71e523623e1c47b3843932bda8827830", "surrey-floodplain", "City of Surrey")
    source["licence"] = "Open Government License – City of Surrey"
    source["attribution"] = "Contains information licensed under the Open Government License – City of Surrey."
    source["referral"] = {"label": "Open Government License – City of Surrey",
                          "url": "https://opendata-surrey.hub.arcgis.com/pages/55089a19491a4fe59a41e059fd8af708"}
    sources.append(source)
    project = Transformer.from_crs(4326, 26910, always_xy=True).transform
    convert = Transformer.from_crs(3347, 26910, always_xy=True).transform
    flood = shapely.union_all([shapely.make_valid(shapely.transform(shape(f["geometry"]), project, interleaved=False)) for f in features])
    if flood.is_empty:
        raise ValueError("Empty Surrey floodplain")
    defs["floodplain"] = definition("Floodplain overlap", "percent", source["id"],
                                    "Share of the tract inside Surrey’s estimated 200-year floodplain. Flooding can exceed this limit or recur more often. Check property-specific information.",
                                    "Area of the union of the mapped polygons within the tract, calculated in UTM zone 10N.",
                                    source["referencePeriod"])
    for code, geom in tracts.items():
        polygon = shapely.transform(geom, convert, interleaved=False)
        rows[code]["metrics"]["floodplain"] = cell(round(100 * flood.intersection(polygon).area / polygon.area, 1))


def montreal_source(sid, title, slug, path, year, released, change):
    source = source_record("montreal-" + sid, title, "Ville de Montréal", "https://donnees.montreal.ca/dataset/" + slug,
                           meta_for(path)["url"], [path], year, release=released, transformations=[change],
                           licence="Creative Commons Attribution 4.0 International")
    source["attribution"] = f"Adapted from Ville de Montréal open data. {change}"
    source["referral"] = {"label": "CC BY 4.0", "url": "https://creativecommons.org/licenses/by/4.0/"}
    return source


def montreal(tracts, rows, defs, sources):
    codes = list(tracts)
    index = shapely.STRtree(list(tracts.values()))

    def match(lon, lat):
        ids = index.query(shapely.Point(*TO_LAMBERT(float(lon), float(lat))), predicate="within")
        if len(ids) > 1:
            raise ValueError("Overlapping 2021 census tracts")
        return codes[ids[0]] if len(ids) else None

    air, sites, roads = fetch(AIR), fetch(SITES), fetch(ROADS)
    sources.extend([
        montreal_source("air", "Air quality network · poor air days by station", "rsqa-bilans-annuels-qualite-air",
                        air, "2025", "2026-06-09", "Count each 2025 date marked for a station once."),
        montreal_source("stations", "Air quality monitoring stations", "rsqa-liste-des-stations",
                        sites, "May 2026 inventory", "2026-05-22", "Use the coordinates of monitors in the 2025 report, including sites since closed."),
        montreal_source("collisions", "Police-reported road collisions", "collisions-routieres",
                        roads, "2021", "2022-10-06", "Count 2021 reports with pedestrian or cyclist casualties, reliable location flags and coordinates strictly inside a tract."),
    ])
    defs["air"] = definition("Poor air days at monitor", "count", "montreal-air",
                             "Days reported at an individual air station in 2025. Conditions vary within a tract. No values are assigned to nearby areas without a monitor.",
                             "Station-specific measurements, shown only in the tract containing the station.", "2025")
    defs["roadSafety"] = definition("Pedestrian or cyclist collisions", "count", "montreal-collisions",
                                    "Police reports of motor vehicle collisions with a pedestrian or cyclist killed or injured. The count excludes highways and uncertain locations. Traffic volume affects counts.",
                                    "Montréal road network, using the municipal archive before the 2023 SAAQ revision.")
    with air.open(encoding="utf-8-sig") as stream:
        reader = csv.DictReader(stream)
        sites_in_report = [s for s in reader.fieldnames if s.isdigit()]
        days, dates = Counter(), set()
        for record in reader:
            date = record[reader.fieldnames[0]]
            if date in dates or not date.startswith("2025-") or any(record[s] not in ("", "x") for s in sites_in_report):
                raise ValueError("Review Montréal monitoring flags")
            dates.add(date)
            days.update(s for s in sites_in_report if record[s] == "x")
    with sites.open(encoding="utf-8-sig") as stream:
        stations = {r["numero_station"]: r for r in csv.DictReader(stream)}
    readings = {}
    for site in sites_in_report:
        r = stations[site]
        code = match(r["longitude"], r["latitude"])
        if code:
            if code in readings:
                raise ValueError("Do not average stations")
            readings[code] = days[site]
            rows[code]["amenities"].append({"name": r["nom"].strip(), "category": f"2025 air monitor {site}", "sourceId": "montreal-stations"})
    with roads.open(encoding="utf-8-sig") as stream:
        collisions, seen = Counter(), set()
        for row in csv.DictReader(stream):
            if (row["AN"] != "2021" or row["CD_MUNCP"] != "66023" or row["LOC_COTE_QD"] != "A" or row["LOC_IMPRECISION"] != "N"
                    or not (int(row["NB_VICTIMES_PIETON"] or 0) or int(row["NB_VICTIMES_VELO"] or 0))):
                continue
            if row["NO_SEQ_COLL"] in seen:
                raise ValueError("Duplicate collision")
            seen.add(row["NO_SEQ_COLL"])
            if code := match(row["LOC_LONG"], row["LOC_LAT"]):
                collisions[code] += 1
    if len(dates) != 27 or len(sites_in_report) != 11 or len(seen) != 1230:
        raise ValueError("Review Montréal coverage")
    for code, row in rows.items():
        row["metrics"].update(air=cell(readings.get(code), "No 2025 reporting station matched this tract."),
                              roadSafety=cell(collisions[code]))
