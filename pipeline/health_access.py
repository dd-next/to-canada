"""Rebuild the stand-alone profile snapshot from the two dated releases."""
import csv
import io
import json
import zipfile
from pathlib import Path
import subprocess

import openpyxl

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src/data/health-access.json"
SURVEY = "https://www150.statcan.gc.ca/n1/tbl/csv/13100962-eng.zip"
WAITS = "https://www.cihi.ca/sites/default/files/document/wait-times-priority-province-canada-2008-2025-data-tables-en.xlsx"
INDICATORS = {
    "Has a regular health care provider": "provider",
    "Experienced difficulties getting non-urgent primary health care in the past 12 months": "difficulty",
    "Had unmet health care needs in the past 12 months": "unmet",
}
STATS = {
    "Percentage": "value",
    "Low 95% confidence interval, percentage": "low",
    "High 95% confidence interval, percentage": "high",
}
SCANS = {"CT Scan": "CT", "MRI Scan": "MRI"}
PERCENTILES = {"50th percentile": "median", "90th percentile": "p90"}


def add(record, key, value):
    if key in record:
        raise ValueError(f"Duplicate observation for {key}")
    record[key] = value


def extract(survey, waits):
    places = json.loads((ROOT / "public/data/places.json").read_text())
    codes = {p["geo"]["province"]["name"]: p["province"] for p in places
             if p["province"] not in {"YT", "NT", "NU"}}
    if len(codes) != 10:
        raise ValueError("Expected ten provinces")
    data = {code: {} for code in codes.values()}
    with zipfile.ZipFile(survey) as archive, archive.open("13100962.csv") as stream:
        for row in csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig")):
            metric = INDICATORS.get(row["Indicators "])
            stat = STATS.get(row["Characteristics"])
            if (row["REF_DATE"] != "2024" or row["GEO"] not in codes or not metric or not stat
                    or row["Gender"] != "Both genders" or row["Age group"] != "Total, 18 years and over"):
                continue
            if row["STATUS"] or row["UOM"] != "Percent" or row["SCALAR_FACTOR"] != "units":
                raise ValueError(f"Review flagged or changed series {row['VECTOR']}")
            add(data[codes[row["GEO"]]].setdefault(metric, {}), stat, float(row["VALUE"]))

    workbook = openpyxl.load_workbook(waits, read_only=True, data_only=True)
    for row in workbook["Table 1"].values:
        level, province, region, service, measure, year, unit, result = row[:8]
        if (level != "Provincial" or str(year) != "2025" or service not in SCANS
                or measure not in PERCENTILES):
            continue
        if region != "n/a" or unit != "Days":
            raise ValueError(f"Unexpected wait basis for {province}")
        add(data[codes[province]].setdefault(SCANS[service], {}), PERCENTILES[measure],
            None if result == "n/a" else float(result))
    for row in workbook["Table 2"].values:
        province, service, year, note = row[:4]
        if str(year) == "2025" and service in SCANS:
            record = data[codes[province]][SCANS[service]]
            add(record, "exception", None if note == "n/a" else note.strip())
    workbook.close()
    for province in data.values():
        for metric in INDICATORS.values():
            r = province[metric]
            if not 0 <= r["low"] <= r["value"] <= r["high"] <= 100:
                raise ValueError(f"Invalid interval for {metric}")
        for scan in SCANS.values():
            r = province[scan]
            if r["median"] is None and r["p90"] is None:
                province[scan] = None
            elif not 0 <= r["median"] <= r["p90"] or "exception" not in r:
                raise ValueError(f"Check {scan} waits and exceptions")
    return data


if __name__ == "__main__":
    def download(url):
        return io.BytesIO(subprocess.check_output(["curl", "-fsSL", "--max-time", "90", url]))

    snapshot = extract(download(SURVEY), download(WAITS))
    OUTPUT.write_text(json.dumps(snapshot, indent=2, sort_keys=True) + "\n")
