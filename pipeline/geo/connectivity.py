"""Rebuild the ISED municipal broadband estimates. See docs/CONNECTIVITY.md."""
import csv
import hashlib
import io
import json
import sys
import zipfile
from pathlib import Path

import shapely

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.fetch import fetch

DATA = Path(__file__).resolve().parents[2] / "src/data"
GIS = "https://geo.statcan.gc.ca/geo_wa/rest/services/2021/Digital_boundary_files/MapServer"
ISED = "https://ised-isde.canada.ca/app/scr/sittibc/web/api/openData/"
PROVINCES = ("BC", "AB")


def query(layer, **params):
    path = fetch(f"{GIS}/{layer}/query", params=params)
    result = json.loads(path.read_text())
    if "error" in result:
        raise ValueError(result["error"])
    return result


def blocks(codes):
    # Use dissemination block representative points in the native Lambert CRS.
    where = "CSDUID IN (" + ",".join(f"'{code}'" for code in codes) + ")"
    result = query(9, where=where, outFields="CSDUID", outSR=3347, f="geojson")
    features = result["features"]
    ids = [f["properties"]["CSDUID"] for f in features]
    if sorted(ids) != sorted(codes):
        raise ValueError("Incomplete municipal boundaries")
    index = shapely.STRtree([shapely.geometry.shape(f["geometry"]) for f in features])
    offset = 0
    matches = {}
    while True:
        result = query(13, where="PRUID IN ('48','59')", outFields="DBUID,DBRPLAMX,DBRPLAMY",
                       returnGeometry="false", orderByFields="OBJECTID", resultOffset=offset,
                       resultRecordCount=6000, f="json")
        rows = [f["attributes"] for f in result["features"]]
        points = shapely.points([(r["DBRPLAMX"], r["DBRPLAMY"]) for r in rows])
        for point, boundary in zip(*index.query(points, predicate="within")):
            block = rows[point]["DBUID"]
            if block in matches:
                raise ValueError(f"Ambiguous block {block}")
            matches[block] = ids[boundary]
        offset += len(rows)
        if not result.get("exceededTransferLimit"):
            return matches


def records(path, member):
    with zipfile.ZipFile(path) as archive, archive.open(member) as stream:
        yield from csv.reader(io.TextIOWrapper(stream, encoding="utf-8-sig"))


def aggregate(weights, speeds, mapping, totals):
    fields = next(weights)
    key, block, weight = [fields.index(k) for k in ("PHH_ID", "DBUID_Ididu", "URDwell2021_RH2021")]
    selected = {}
    for row in weights:
        code = mapping.get(row[block])
        if code and float(row[weight]) > 0:
            if row[key] in selected:
                raise ValueError("Duplicate dwelling record")
            selected[row[key]] = (code, float(row[weight]))

    fields = next(speeds)
    key, combined, wired = [fields.index(k) for k in ("PHH_ID", "Combined_50_10_Combine", "Wired_50_10_Filaire")]
    seen = set()
    for row in speeds:
        if row[key] not in selected:
            continue
        if row[key] in seen or (row[combined], row[wired]) not in {("0", "0"), ("1", "0"), ("1", "1")}:
            raise ValueError(f"Invalid service record {row[key]}")
        seen.add(row[key])
        code, weight = selected[row[key]]
        totals[code][0] += weight
        totals[code][1] += weight * int(row[combined])
        totals[code][2] += weight * int(row[wired])
    if len(seen) != len(selected):
        raise ValueError("Missing coverage records")


def build(phh, speeds, census):
    codes = [p["csduid"] for p in json.loads((DATA / "municipalities.json").read_text())
             if p["province"] in PROVINCES]
    mapping = blocks(codes)
    totals = {code: [0., 0., 0.] for code in codes}
    for province in PROVINCES:
        aggregate(records(phh, f"PHH_2021_CSV/PHH-{province}.csv"),
                  records(speeds, f"PHH_Speeds_Current-PHH_Vitesses_Actuelles_{province}.csv"),
                  mapping, totals)
    rows = records(census, "98100002.csv")
    fields = next(rows)
    occupied = fields.index("Population and dwelling counts (13): Private dwellings occupied by usual residents, 2021 [7]")
    targets = {"2021A0005" + c for c in codes}
    counts = {row[2][-7:]: int(row[occupied]) for row in rows if len(row) > 2 and row[2] in targets}
    output = []
    for code, (total, combined, wired) in totals.items():
        if abs(counts[code] - total) > 0.001 or total <= 0:
            raise ValueError(f"Weight mismatch {code}: {counts[code]} vs {total}")
        output.append({"csduid": code, "occupied": counts[code],
                       "combined": round(combined, 4), "wired": round(wired, 4)})
    (DATA / "municipal-connectivity.json").write_text(json.dumps(output, indent=2) + "\n")


def archive(name, checksum):
    path = fetch(ISED + name)
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != checksum:
            raise ValueError(f"Review the new {name} release and update evidence dates before rebuilding")
    return path


if __name__ == "__main__":
    from common.statcan import table_zip

    build(archive("PHH_2021_CSV.zip", "6bf9b215bf16d6cc9875d0a8d09856088461af9d1d0c79f3766d553f2f00d1c2"),
          archive("NBD_PHH_Speeds.zip", "ec488f39f9adecbf69d00fd7d042646b24473889869581b1264bd0582c8afa55"),
          table_zip("98-10-0002-01")[0])
