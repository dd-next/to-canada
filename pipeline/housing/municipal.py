"""Build municipal housing snapshots from the 2021 Census Profile."""
import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.fetch import fetch, meta_for

DIRECTORY = Path(__file__).resolve().parents[2] / "src/data/municipalities.json"
OUTPUT = DIRECTORY.with_name("municipal-housing.json")
PRINCIPAL = DIRECTORY.with_name("principal-populations.json")
PRINCIPAL_OUTPUT = DIRECTORY.with_name("principal-housing.json")
API = "https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/data/STC_CP,DF_CSD,1.3"
# SDMX 1.3 characteristic codes differ from the bulk profile CSV. Notes 61 and
# 65 identify the shelter-cost-to-income ratio and monthly costs respectively.
FIELDS = {"1470": "ownerPercent", "1472": "ownerMedian", "1478": "renterPercent", "1480": "renterMedian"}
SCOPE = {"DATAFLOW": "STC_CP:DF_CSD(1.3)", "FREQ": "A5", "TIME_PERIOD": "2021",
         "GENDER": "1", "STATISTIC": "1", "TOPIC": "10", "GEO_LEVEL": "4",
         "RELEASE_DATE": "2022-09-21"}


def parse(rows, codes):
    result = {code: {} for code in codes}
    for row in rows:
        code = row["ALT_GEO_CODE"]
        field = FIELDS[row["CHARACTERISTIC"]]
        percent = field.endswith("Percent")
        if (code not in result or row["REF_AREA"] != "2021A0005" + code
                or any(row[k] != v for k, v in SCOPE.items())
                or row["NOTE"] != ("61" if percent else "65")):
            raise ValueError(f"Unexpected Census scope for {code}/{field}")
        record = result[code]
        if field in record or row["FLAG"]:
            raise ValueError(f"Duplicate or flagged cell for {code}/{field}: {row['FLAG']}")
        value = float(row["OBS_VALUE"]) if percent else int(row["OBS_VALUE"])
        rate = float(row["TNR_LF"])
        if not (0 <= rate <= 100 and (0 <= value <= 100 if percent else value >= 0)):
            raise ValueError(f"Invalid Census value for {code}/{field}")
        if record.setdefault("nonResponsePercent", rate) != rate:
            raise ValueError(f"Inconsistent long-form non-response rate for {code}")
        record[field] = value
    for code, record in result.items():
        if set(record) != {*FIELDS.values(), "nonResponsePercent"}:
            raise ValueError(f"Incomplete Census Profile for {code}")
    return result


def build(codes):
    records, dates = {}, set()
    for start in range(0, len(codes), 40):
        batch = codes[start:start + 40]
        areas = "+".join("2021A0005" + code for code in batch)
        path = fetch(f"{API}/A5.{areas}.1.{'+'.join(FIELDS)}.1?format=csv")
        dates.add(meta_for(path)["retrievedAt"][:10])
        with path.open(encoding="utf-8-sig") as source:
            records.update(parse(csv.DictReader(source), batch))
    return {"released": SCOPE["RELEASE_DATE"], "retrieved": sorted(dates), "byCsd": records}


if __name__ == "__main__":
    supplementary = [p["csduid"] for p in json.loads(DIRECTORY.read_text(encoding="utf-8"))]
    principal = list(json.loads(PRINCIPAL.read_text(encoding="utf-8")))
    if set(supplementary) & set(principal):
        raise ValueError("Overlapping principal and supplementary municipalities")
    for path, codes in [(OUTPUT, supplementary), (PRINCIPAL_OUTPUT, principal)]:
        path.write_text(json.dumps(build(codes), indent=2, sort_keys=True) + "\n", encoding="utf-8")
