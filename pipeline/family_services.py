"""Rebuild the directory snapshot. Review changed releases and recheck AB examples before publication."""
from datetime import date
from io import BytesIO
import json
from pathlib import Path
from urllib.request import urlopen

import openpyxl

ROOT = Path(__file__).resolve().parents[1]
WFS = ("https://openmaps.gov.bc.ca/geo/pub/wfs?service=WFS&version=2.0.0&request=GetFeature"
       "&typeNames=pub:WHSE_IMAGERY_AND_BASE_MAPS.GSR_{}_SVW&outputFormat=application/json")
SCHOOLS = "https://education.alberta.ca/media/1626669/authority_and_school.xlsx"
HOSPITALS = ("https://services5.arcgis.com/7KHJ4f28UDLgUq2U/arcgis/rest/services/"
             "Alberta_Hospitals/FeatureServer/23/query?where=1%3D1&outFields=*&returnGeometry=false&f=json")
BC = {"nanaimo", "tofino", "ucluelet", "courtenay", "campbell-river", "squamish", "whistler", "kamloops"}
AB = {"banff", "canmore", "red-deer", "lethbridge"}


def fetch(url):
    with urlopen(url, timeout=90) as response:
        return response.read()


def bc_layer(name):
    data = json.loads(fetch(WFS.format(name)))
    rows = [feature["properties"] for feature in data["features"]]
    if not rows or len(rows) != data["numberMatched"]:
        raise ValueError(f"Incomplete {name}")
    dates = {row["DATE_UPDATED"].removesuffix("Z") for row in rows}
    if len(dates) != 1:
        raise ValueError(f"Mixed dates in {name}")
    return rows, dates.pop()


def matches(rows, field, city):
    return [row for row in rows if (row[field] or "").strip().casefold() == city.casefold()]


def snapshot():
    schools, school_date = bc_layer("SCHOOLS_K_TO_12")
    care, care_date = bc_layer("CHILD_CARE_PROVIDERS")
    hospitals, hospital_date = bc_layer("HOSPITALS")
    book = openpyxl.load_workbook(BytesIO(fetch(SCHOOLS)), read_only=True)
    rows = book.active.iter_rows(min_row=3, values_only=True)
    header = next(rows)
    ab_schools = [dict(zip(header, row)) for row in rows if row and row[0]]
    dates = {row["Extract Date"].date().isoformat() for row in ab_schools}
    if len(dates) != 1:
        raise ValueError("Inconsistent school extract dates")
    ahs = json.loads(fetch(HOSPITALS))
    if ahs.get("exceededTransferLimit") or not ahs.get("features"):
        raise ValueError("Incomplete AHS hospital layer")
    ab_hospitals = [feature["attributes"] for feature in ahs["features"]]
    if not all(any(provider["SERVICE_TYPE_DESC"] == service for provider in care)
               for service in ("Licensed Group", "Licensed Family")):
        raise ValueError("Missing licensed child care category")
    places = {}
    for place in json.loads((ROOT / "src/data/municipalities.json").read_text()):
        key, city = place["id"], place["name"]
        if key in BC and place["province"] == "BC":
            selected = [r for r in matches(schools, "LOCALITY", city) if r["FACILITY_TYPE"] == "Standard School"]
            providers = [r for r in matches(care, "LOCALITY", city)
                         if r["SERVICE_TYPE_DESC"] in ("Licensed Group", "Licensed Family")]
            names = [r["OCCUPANT_NAME"] for r in matches(hospitals, "LOCALITY", city)]
            places[key] = dict(schools=len(selected), childcare=len(providers), hospitals=names)
        elif key in AB and place["province"] == "AB":
            flags = ("Elementary Taught", "Junior High Taught", "Senior High Taught")
            selected = [r for r in matches(ab_schools, "School City", city)
                        if r["School Province"] == "AB" and any(r[f] == "Y" for f in flags)]
            names = [r["Hospital_N"] for r in matches(ab_hospitals, "Location", city)]
            places[key] = dict(schools=len(selected), childcare=None, hospitals=names)
    if places.keys() != BC | AB or not all(row["schools"] for row in places.values()):
        raise ValueError("Check municipality and school matches")
    if any(not places[key]["childcare"] for key in BC):
        raise ValueError("Review loss of licensed child care coverage")
    if any(not places[key]["hospitals"] for key in AB):
        raise ValueError("Review missing Alberta hospital coverage")
    if any(not isinstance(name, str) or not name.strip() for row in places.values() for name in row["hospitals"]):
        raise ValueError("Review unnamed hospital")
    return dict(retrieved=date.today().isoformat(), bcSchools=school_date, bcCare=care_date,
                bcHospitals=hospital_date, abSchools=dates.pop(), abSchoolsUrl=SCHOOLS, places=places)


if __name__ == "__main__":
    target = ROOT / "src/data/familyServices.json"
    target.write_text(json.dumps(snapshot(), indent=2, ensure_ascii=False) + "\n")
