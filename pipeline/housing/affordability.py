"""Join fixed 2021 Census editions on principal census subdivisions only."""
from __future__ import annotations

import csv
import io
import json
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.fetch import fetch, meta_for
from housing.municipal import API, DIRECTORY, OUTPUT, PRINCIPAL_OUTPUT, FIELDS

TARGET = DIRECTORY.with_name("affordability.json")
PREFIX = "2021A0005"
INCOME = "2022-07-13"
HOUSING = "2022-09-21"
# SDMX 1.3 codes, not the ids in the bulk Census Profile.
MEDIANS = {"individual": ("113", "115"), "household": ("229", "230"),
           "single": ("232", "233"), "multiple": ("235", "236"), "family": ("288", "289")}
NOTES = {"1470": "61", "1471": "63", "1472": "65", "1474": "66",
         "1477": "67", "1478": "61", "1479": "63", "1480": "65"}
# Statistic 4 gives published percentages, including the *combined* owner and
# renter shares. Do not average tenure shares or divide independently rounded counts.
CODES = {"1": [i for pair in MEDIANS.values() for i in pair] + list(NOTES), "4": ["1453", "1466"]}
RATES = {"1453", "1466", "1470", "1471", "1477", "1478", "1479"}
HOUSEHOLDS = {"5": "couple", "6": "children", "7": "oneParent"}
TENANTS = {**HOUSEHOLDS, "9": "nonFamily"}


def percent(s):
    value = float(s)
    if not 0 <= value <= 100:
        raise ValueError(f"Invalid percentage {s}")
    return value


def parse_profile(rows, codes, statistic):
    result = {code: {} for code in codes}
    for row in rows:
        code, i = row["ALT_GEO_CODE"], row["CHARACTERISTIC"]
        income = int(i) < 1000
        expected = dict(DATAFLOW="STC_CP:DF_CSD(1.3)", FREQ="A5", TIME_PERIOD="2021",
                        REF_AREA=PREFIX + code, GENDER="1", GEO_LEVEL="4", PROV_TERR=code[:2],
                        TOPIC="7" if income else "10", NOTE=NOTES.get(i, ""),
                        RELEASE_DATE=INCOME if income else HOUSING, STATISTIC=statistic,
                        DECIMALS="1" if i in RATES else "0")
        if code not in result or i not in CODES[statistic] or any(row[k] != v for k, v in expected.items()):
            raise ValueError(f"Unexpected Census Profile scope for {code}/{i}")
        record = result[code]
        if i in record:
            raise ValueError(f"Repeated cell for {code}/{i}")
        if row["FLAG"] in {"1", "2", "4", "6", "O"}:
            record[i] = None
        elif row["FLAG"]:
            raise ValueError(f"Review new Census quality flag for {code}/{i}")
        else:
            record[i] = percent(row["OBS_VALUE"]) if i in RATES else int(row["OBS_VALUE"])
            if not income and record[i] < 0:
                raise ValueError(f"Negative housing cost for {code}/{i}")
        for k in ("TNR_LF", "TNR_SF"):
            rate = percent(row[k])
            if record.setdefault(k, rate) != rate:
                raise ValueError(f"Inconsistent non-response for {code}")
    if any(set(r) != {*CODES[statistic], "TNR_SF", "TNR_LF"} for r in result.values()):
        raise ValueError("Incomplete Census Profile batch")
    return result


def profiles(codes, previous):
    result, dates = {}, []
    for start in range(0, len(codes), 40):
        batch = codes[start:start + 40]
        areas = "+".join(PREFIX + code for code in batch)
        totals, shares = {}, {}
        for stat, fields in CODES.items():
            path = fetch(f"{API}/A5.{areas}.1.{'+'.join(fields)}.{stat}?format=csv")
            dates.append(meta_for(path)["retrievedAt"])
            with path.open(encoding="utf-8-sig") as source:
                (totals if stat == "1" else shares).update(parse_profile(csv.DictReader(source), batch, stat))
        for code in batch:
            t, s = totals[code], shares[code]
            # Keep the existing municipal cost series as the sole copy of these values.
            if (any(t[k] != s[k] for k in ("TNR_LF", "TNR_SF"))
                    or previous[code] != {**{v: t[k] for k, v in FIELDS.items()}, "nonResponsePercent": t["TNR_LF"]}):
                raise ValueError(f"Review municipal shelter data for {code} before updating")
            result[code] = {key: [t[i], t[j]] for key, (i, j) in MEDIANS.items()}
            result[code].update(burden=s["1453"], need=s["1466"], ownerNeed=t["1471"],
                                renterNeed=t["1479"], subsidized=t["1477"],
                                homeValue=t["1474"], shortNonResponse=t["TNR_SF"])
    return result, min(dates)


def cell(row, index):
    value, symbol = row[index:index+2]
    if symbol in ("x", "...", "..", "F"):
        return None
    if symbol:
        raise ValueError(f"Review new table symbol {symbol}")
    return int(value)


def table_cells(rows, codes, pid):
    """Read wide CSV by exact labels and coordinates. Adjacent symbols override values."""
    income = pid == "98100057"
    header = next(rows)
    values = (10, 14) if income else (16,)
    if (len(header) != (18 if income else 24)
            or any(header[i+1] != "Symbol" for i in values)
            or header[:3] != ["REF_DATE", "GEO", "DGUID"]
            or header[5 if income else 7] != "Coordinate"
            or (income and not (header[10].endswith("Median household total income (2020) (2020 constant dollars)[3]")
                                and header[14].endswith("Median household after-tax income (2020) (2020 constant dollars)[5]")))
            or (not income and not header[16].endswith(":Renter[5]"))):
        raise ValueError(f"Unexpected columns in {pid}")
    result = {code: {} for code in codes}
    dguids = {PREFIX + code: code for code in codes}
    labels = {"5": "Without children", "6": "With children", "9": "Non-census-family households",
              "7": "One one-parent census family" if income else
                   "One-census-family household without additional persons: one-parent family"}
    bands = {"2": "Spending less than 30% of income on shelter costs",
             "3": "Spending 30% or more of income on shelter costs"}
    for row in rows:
        if not row or row[2] not in dguids:
            continue
        code = dguids[row[2]]
        if row[0] != "2021" or len(row) != len(header):
            raise ValueError(f"Invalid row for {code} in {pid}")
        record = result[code]
        if income:
            _, size, kind = row[5].split(".")
            if size != "1" or kind not in HOUSEHOLDS:
                continue
            if row[3] != "Total - Households by household size" or row[4] != labels[kind]:
                raise ValueError(f"Household definition changed in {pid}")
            key, value = HOUSEHOLDS[kind], [cell(row, 10), cell(row, 14)]
        else:
            _, reserve, kind, stat, band = row[7].split(".")
            if reserve != "3" or kind not in TENANTS or stat != "1" or band not in bands:
                continue
            if row[3:7] != ["Off reserve", labels[kind], "Number of private households", bands[band]]:
                raise ValueError(f"Rental group definition changed in {pid}")
            key, value = (TENANTS[kind], band), cell(row, 16)
            if value is not None and (value < 0 or value % 5):
                raise ValueError(f"Invalid rounded count for {code}")
        if key in record:
            raise ValueError(f"Repeated cell for {code}/{key}")
        record[key] = value
    expected = set(HOUSEHOLDS.values()) if income else {(k, i) for k in TENANTS.values() for i in bands}
    if any(set(record) != expected for record in result.values()):
        raise ValueError(f"Missing CSD or categories in {pid}")
    if income:
        return result
    return {code: {"renters": {k: [r[k, "2"], r[k, "3"]] for k in TENANTS.values()}}
            for code, r in result.items()}


def build():
    previous = json.loads(OUTPUT.read_text())["byCsd"] | json.loads(PRINCIPAL_OUTPUT.read_text())["byCsd"]
    places = json.loads((TARGET.parents[2] / "public/data/places.json").read_text())
    codes = sorted([p["csduid"] for p in json.loads(DIRECTORY.read_text())]
                   + [p["geo"]["principalCsd"]["id"] for p in places])
    if codes != sorted(previous):
        raise ValueError("Principal CSD codes must be unique and match the housing snapshot")
    records, checked = profiles(codes, previous)
    retrieved = {"profile": checked}
    for pid in ("98100057", "98100255"):
        path = fetch(f"https://www150.statcan.gc.ca/n1/tbl/csv/{pid}-eng.zip")
        retrieved[pid] = meta_for(path)["retrievedAt"]
        with zipfile.ZipFile(path) as archive, archive.open(pid + ".csv") as source:
            rows = csv.reader(io.TextIOWrapper(source, encoding="utf-8-sig", newline=""))
            for code, cells in table_cells(rows, codes, pid).items():
                records[code].update(cells)
    return {"retrieved": retrieved, "byCsd": records}


if __name__ == "__main__":
    snapshot = build()
    # One compact, independently reviewable line per municipality.
    lines = [f'    "{code}": {json.dumps(row)}' for code, row in snapshot["byCsd"].items()]
    stage = TARGET.with_suffix(".tmp")
    stage.write_text('{\n  "retrieved": ' + json.dumps(snapshot["retrieved"]) +
                     ',\n  "byCsd": {\n' + ',\n'.join(lines) + '\n  }\n}\n')
    stage.replace(TARGET)
