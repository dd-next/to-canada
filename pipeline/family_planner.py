"""Refresh Family's two survey extracts and the BC public school map together."""
import csv
from io import TextIOWrapper
import json
from pathlib import Path
import sys
from zipfile import ZipFile

from shapely.geometry import shape

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
from common.fetch import fetch, meta_for

PROVINCES = {
    "NL": ("10", "Newfoundland and Labrador"), "PE": ("11", "Prince Edward Island"),
    "NS": ("12", "Nova Scotia"), "NB": ("13", "New Brunswick"), "QC": ("24", "Quebec"),
    "ON": ("35", "Ontario"), "MB": ("46", "Manitoba"), "SK": ("47", "Saskatchewan"),
    "AB": ("48", "Alberta"), "BC": ("59", "British Columbia"), "YT": ("60", "Yukon"),
    "NT": ("61", "Northwest Territories"), "NU": ("62", "Nunavut"),
}
WFS = ("https://openmaps.gov.bc.ca/geo/pub/wfs?service=WFS&version=2.0.0&request=GetFeature"
       "&typeNames=pub:{}&outputFormat=application/json")


def source(url, sources):
    path = fetch(url)
    meta = meta_for(path)
    sources.append(dict(url=url, retrieved=meta["retrievedAt"][:10], sha256=meta["sha256"]))
    return path


def table(pid, year, sources):
    path = source(f"https://www150.statcan.gc.ca/n1/tbl/csv/{pid}-eng.zip", sources)
    with ZipFile(path) as archive, archive.open(pid + ".csv") as raw:
        rows = list(csv.DictReader(TextIOWrapper(raw, encoding="utf-8-sig")))
    if max(r["REF_DATE"] for r in rows) != year:
        raise ValueError("Review the survey edition before changing year or age definitions")
    return [r for r in rows if r["REF_DATE"] == year]


def cell(row):
    code = row["STATUS"]
    if code not in {"", "A", "B", "C", "D", "E", "F", "x", ".."}:
        raise ValueError(f"Unexpected survey status {code}")
    value = None if code in {"F", "x", ".."} else float(row["VALUE"])
    if value is not None and not 0 < value < 3000:
        raise ValueError("Review unusual fee")
    return dict(amount=value, quality=code)


def childcare():
    sources = []
    monthly = table("42100053", "2025", sources)
    daily = table("42100071", "2024", sources)
    result = {}
    for code, (pr, name) in PROVINCES.items():
        rates = {}
        for key, age in [("younger", "Children 0 to 3 years old"), ("older", "Children 4 and 5 years old")]:
            matches = [r for r in monthly if r["DGUID"] == "2021A0002" + pr and r["GEO"] == name
                       and r["Timeframe"] == "Monthly" and r["Age group"] == age
                       and r["Main child care arrangement"] == "Daycare centre, preschool, or childcare centre (CPE)"
                       and r["Hours of child care per week"] == "Full-time - 30 or more hours per week"
                       and r["UOM"] == "Current dollars" and r["SCALAR_FACTOR"] == "units"]
            mean, = [r for r in matches if r["Statistics"] == "Mean"]
            rate = cell(mean)
            if rate["amount"] is not None:
                for edge in ("Lower", "Upper"):
                    bound, = [r for r in matches if r["Statistics"] == f"{edge} limit of the 95% confidence interval, mean"]
                    rate[edge.lower()] = float(bound["VALUE"])
                if not rate["lower"] <= rate["amount"] <= rate["upper"]:
                    raise ValueError("Unexpected fee confidence interval")
            rates[key] = rate
        # These are provider fees for children attending school. The published
        # age definition differs by province, so retain it with the observation.
        school, = [r for r in daily if r["GEO"].startswith(name + ", ")
                   and "who attend school" in r["GEO"] and "kindergarten age" not in r["GEO"]
                   and r["Indicator"] == "Average daily fee of centre-based child care providers"
                   and r["UOM"] == "Dollars" and r["SCALAR_FACTOR"] == "units"]
        rates["school"] = {**cell(school), "group": school["GEO"].split(", ", 1)[1]}
        result[code] = rates
    return dict(sources=sources, rates=result)


def layer(name, sources):
    data = json.loads(source(WFS.format(name), sources).read_text())
    if (data["numberMatched"] != len(data["features"])
            or not data["crs"]["properties"]["name"].endswith("EPSG::3005")):
        raise ValueError("Incomplete or reprojected BC layer")
    return data["features"]


def school_map():
    sources = []
    schools = layer("WHSE_IMAGERY_AND_BASE_MAPS.GSR_SCHOOLS_K_TO_12_SVW", sources)
    boundaries = layer("WHSE_TANTALIS.TA_SCHOOL_DISTRICTS_SVW", sources)
    updated, = {s["properties"]["DATE_UPDATED"].removesuffix("Z") for s in schools}
    districts, polygons = [], {}
    for feature in boundaries:
        props = feature["properties"]
        code = props["SCHOOL_DISTRICT_NUMBER"]
        polygon = shape(feature["geometry"])
        if code in polygons or not polygon.is_valid or polygon.geom_type != "Polygon":
            raise ValueError("Review BC district geometry or number")
        polygons[code] = polygon
        simple = polygon.simplify(100)
        # North is up in the SVG. Keep BC Albers metres for both layers.
        path = "".join("M" + " ".join(f"{round(x)},{-round(y)}" for x, y in ring.coords) + "Z"
                       for ring in [simple.exterior, *simple.interiors])
        districts.append(dict(id=code, name=props["SCHOOL_DISTRICT_NAME"], path=path))
    if len(polygons) != 59:
        raise ValueError("Review the number of spatial districts")
    points = []
    omissions = {"missing": 0, "outside": 0}
    for feature in schools:
        row = feature["properties"]
        if row["SCHOOL_CATEGORY"] != "Public School" or row["FACILITY_TYPE"] != "Standard School":
            continue
        if feature["geometry"] is None:
            omissions["missing"] += 1
            continue
        code = int(row["DISTRICT_NUMBER"])
        point = shape(feature["geometry"])
        # The francophone board (93) has no polygon. Preserve its identity.
        if code == 93:
            if row["DISTRICT_NAME"] != "Conseil scolaire francophone" or not any(
                    p.covers(point) for p in polygons.values()):
                raise ValueError("Review francophone school")
        elif not polygons[code].covers(point):
            omissions["outside"] += 1
            continue
        points.append(dict(name=row["OCCUPANT_NAME"], area=row["LOCALITY"] or "", district=code,
                           level=row["SCHOOL_EDUCATION_LEVEL"], x=round(point.x), y=-round(point.y)))
    if (len(points) < 1300 or sum(omissions.values()) > 40
            or {s["district"] for s in points} != set(polygons) | {93}):
        raise ValueError("Review BC school coverage")
    return dict(sources=sources, updated=updated, omissions=omissions,
                districts=sorted(districts, key=lambda d: d["name"]),
                schools=sorted(points, key=lambda s: (s["name"], s["district"], s["x"], s["y"])))


if __name__ == "__main__":
    fees, schools = childcare(), school_map()
    folder = ROOT / "src" / "data"
    (folder / "family-care.json").write_text(json.dumps(fees, ensure_ascii=False, indent=2) + "\n")
    (folder / "family-schools.json").write_text(json.dumps(schools, ensure_ascii=False, separators=(",", ":")) + "\n")
