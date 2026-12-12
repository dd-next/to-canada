"""Rebuild the supplementary 2021 municipal directory independently of area profiles."""
import csv
import json
import sys
from pathlib import Path

from shapely.geometry import Point, shape

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from geo.places import PRCODE, T_CSD_ALL, full_table_csv, layer_query, proj, unproj

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "src/data/municipalities.json"
PRINCIPAL = OUTPUT.with_name("principal-populations.json")
COUNT = "Population and dwelling counts (13): Population, 2021 [1]"


def selections():
    with Path(__file__).with_suffix(".csv").open(encoding="utf-8") as source:
        return list(csv.DictReader(source))


def marker(feature):
    boundary = shape(feature["geometry"])
    projected = proj(boundary)
    land = max(projected.geoms, key=lambda part: part.area) if projected.geom_type == "MultiPolygon" else projected
    point = unproj(land.representative_point())
    lon, lat = round(point.x, 5), round(point.y, 5)
    if not land.contains(proj(Point(lon, lat))):
        raise ValueError(f"Invalid marker for {feature['properties']['CSDUID']}")
    return lat, lon


def build():
    selected = selections()
    codes = [row["csduid"] for row in selected]
    existing = json.loads((ROOT / "public/data/places.json").read_text(encoding="utf-8"))
    principal = [p["geo"]["principalCsd"] for p in existing]
    all_codes = codes + [csd["id"] for csd in principal]
    for keys in (all_codes,
                 [p["id"] for p in selected + existing]):
        if len(keys) != len(set(keys)):
            raise ValueError("Duplicate place identifier or principal municipality")

    identifiers = {"2021A0005" + code: code for code in all_codes}
    counts = {}
    with full_table_csv(T_CSD_ALL)[0].open(encoding="utf-8-sig") as source:
        for row in csv.DictReader(source):
            code = identifiers.get(row["DGUID"])
            if code:
                if code in counts or row["REF_DATE"] != "2021":
                    raise ValueError(f"Unexpected Census record for {code}")
                counts[code] = (row["GEO"], int(row[COUNT]))

    boundaries = {}
    for start in range(0, len(codes), 25):
        query = "CSDUID IN (" + ",".join(f"'{code}'" for code in codes[start:start + 25]) + ")"
        for feature in layer_query("CSD", query)["features"]:
            code = feature["properties"]["CSDUID"]
            if code in boundaries:
                raise ValueError(f"Duplicate boundary for {code}")
            boundaries[code] = feature

    result = []
    for entry in selected:
        code = entry["csduid"]
        name, population = counts[code]
        feature = boundaries[code]
        props = feature["properties"]
        if (name, entry["type"]) != (props["CSDNAME"], props["CSDTYPE"]):
            raise ValueError(f"Unexpected municipality for {code}")
        lat, lon = marker(feature)
        result.append(dict(id=entry["id"], name=name, province=PRCODE[code[:2]],
                           csduid=code, lat=lat, lon=lon, population=population))
    populations = {}
    for csd in principal:
        code = csd["id"]
        if code not in counts:
            raise ValueError(f"Missing principal municipality for {code}")
        name, population = counts[code]
        if name != csd["name"]:
            raise ValueError(f"Unexpected principal municipality for {code}")
        populations[code] = population
    return result, populations


if __name__ == "__main__":
    directory, populations = build()
    OUTPUT.write_text(json.dumps(directory, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    PRINCIPAL.write_text(json.dumps(populations, sort_keys=True, indent=2) + "\n", encoding="utf-8")
