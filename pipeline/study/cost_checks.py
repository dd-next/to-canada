"""Independent contract and original-coordinate checks for tuition and graduate outcomes."""
from __future__ import annotations

import csv
from html import unescape
import io
import json
import re
from zipfile import ZipFile

from common.fetch import _cache_path

TUITION = ("37-10-0045-01", "37-10-0005-01", "37-10-0006-01")
INCOMES = {"2": "37-10-0281-01", "5": "37-10-0279-01"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def amount(value, flags, context):
    require(isinstance(flags, list) and (bool(flags) if value is None else type(value) in (int, float)),
            f"Missing value without status or invalid official value at {context}")


def validate(tuition, outcomes, budget, field_list, sources, report):
    periods = tuition["periods"]
    require(periods and periods == sorted(set(periods)) and periods[0] == "2016/2017" and
            all(re.fullmatch(r"\d{4}/\d{4}", p) for p in periods), "Tuition academic periods are incomplete")
    require(budget["period"] == periods[-1] and budget["priceBasis"].lower() == "current dollars",
            "Student budget uses another fee period or price basis")
    codes = {r["cip"] for r in field_list["rows"]}
    require(set(tuition["byCip"]) == codes == set(outcomes["byCip"]), "CIP correspondence omits IRCC codes")
    require(report.get("tuition") and report.get("outcomes"), "Missing correspondence reports")
    known_fields = {level: {f["id"] for f in fields} for level, fields in tuition["fields"].items()}
    graduate_fields = {f["id"] for f in outcomes["fields"]}
    unallocated_tuition = {c for c, r in tuition["byCip"].items() if all(not r[level] for level in known_fields)}
    unallocated_income = {c for c, r in outcomes["byCip"].items() if not r["fieldIds"]}
    for name, missing in (("tuition", unallocated_tuition), ("outcomes", unallocated_income)):
        coverage = report[name]
        require(set(coverage["unallocated"]) == missing and coverage["uniqueCodes"] == len(codes)
                and sum(coverage["unallocatedByReason"].values()) == len(missing),
                f"{name} classification coverage disagrees with its published memberships")
    guide = report["tuition"]["guide"]
    require(guide["sourceId"] in sources and guide["period"] == periods[-1] and guide["groups"],
            "Tuition crosswalk has no corresponding official reporting guide")
    for code in codes:
        for level, ids in known_fields.items():
            require(set(tuition["byCip"][code][level]) <= ids, f"CIP {code} refers to an unknown tuition group")
        require(set(outcomes["byCip"][code]["fieldIds"]) <= graduate_fields, f"CIP {code} refers to an unknown graduate group")
    seen = set()
    for row in tuition["series"]:
        key = (row["geo"], row["level"], row["fieldId"], row["studentStatus"])
        require(key not in seen and row["sourceId"] in sources and len(row["points"]) == len(periods), f"Invalid tuition series {key}")
        seen.add(key)
        for pt in row["points"]:
            amount(pt["value"], pt["flags"], key)
        if row["fieldId"] is None and row["studentStatus"] == "international" and row["geo"] != "CA":
            actual = budget["byProvince"].get(row["geo"], {}).get(row["level"])
            require(actual and actual["value"] == row["points"][-1]["value"] and actual["flags"] == row["points"][-1]["flags"],
                    f"Budget differs from provincial table at {key}")
    for geo in budget["byProvince"]:
        require(geo != "CA" and (geo in tuition["geographies"] or geo in {"NT", "NU"}), "Invalid budget geography")
        for level, pt in budget["byProvince"][geo].items():
            if pt["value"] is not None:
                require((geo, level, None, "international") in seen, f"Budget invented a provincial mean at {geo}/{level}")
    require(len(budget["familyMinimums"]) == 7 and all(v > 0 for v in budget["familyMinimums"]) and
            budget["additionalPerson"] > 0 and budget["permitFee"] > 0 and budget["biometricsIndividual"] <= budget["biometricsFamily"],
            "Published study application costs or family scale are invalid")
    require(all(r["sourceId"] in sources and r["url"].startswith("https://") for r in budget["sources"].values()),
            "Budget reference has no official source")
    quals = {q["id"] for q in outcomes["qualifications"]}
    for years, tid in INCOMES.items():
        h = outcomes["horizons"][years]
        require(h["sourceId"] == "statcan-" + tid and h["sourceId"] in sources and
                int(h["cohort"]) + int(years) == h["earningsYear"] and "constant dollars" in h["priceBasis"].lower(),
                "Graduate horizon does not agree with its cohort, price basis or source")
        require(h["cells"] and "TE" in outcomes["geographies"], "Missing graduate geography or study measures")
        for key, cell in h["cells"].items():
            geo, qual, field, status = key.split(".")
            require(geo in outcomes["geographies"] and qual in quals and field in graduate_fields and status in ("all", "international"),
                    f"Unknown graduate coordinate {key}")
            amount(cell["count"], cell["countFlags"], key)
            amount(cell["median"], cell["medianFlags"], key)
    for tid in [*TUITION, *INCOMES.values()]:
        record = sources.get("statcan-" + tid, {})
        require(record.get("tableId") == tid and record.get("releaseDate") and record.get("downloadUrl"), f"No dated source for {tid}")


def official_value(raw):
    return None if raw["STATUS"] in {"..", "...", "x", "X", "F"} or not raw["VALUE"] else int(raw["VALUE"])


def verify_sources(directory, records):
    study = directory / "study"
    tuition = json.loads((study / "tuition.json").read_text())
    outcomes = json.loads((study / "outcomes.json").read_text())
    sources = {s["id"]: s for s in records}
    # Check degree restrictions independently against the guide's printed Canadian CIP titles.
    guide = sources["statcan-tlac-guide"]
    guide_html = _cache_path(guide["url"], None, None).read_text(encoding="utf-8-sig")
    words = " ".join(unescape(re.sub(r"<[^>]+>", " ", guide_html)).split())
    graduate_classes = set(re.findall(r"(\d{2}\.\d{4})\s+(?:(?!\d{2}\.\d{4})[^()]){1,135}\((?:Cert\.,\s*)?MS,\s*MSc,\s*PhD\)", words))
    restricted = graduate_classes & set(tuition["byCip"])
    require(restricted and all(not tuition["byCip"][code]["undergraduate"] for code in restricted),
            "Tuition maps a graduate-only class in the TLAC guide to undergraduate fees")
    if guide["referencePeriod"] == "2026/2027" and "45.0701" in tuition["byCip"]:
        geography = tuition["byCip"]["45.0701"]
        printed = "45.07 Geography and Cartography (Geomatics BA/BSc, Geographic Information Systems/Science BA/BSc)"
        require(printed in words and any(e["text"] == printed and e["prefix"] == "45.07" and e["sourceId"] == guide["id"]
                                         for e in geography.get("credentialEvidence", [])),
                "The geography correspondence lost the TLAC guide's named programs or their credentials")
        path = _cache_path(sources["statcan-cip-2021"]["downloadUrl"], None, None)
        with path.open(encoding="utf-8-sig", newline="") as handle:
            classes = {r["Code"]: r["Class title"] for r in csv.DictReader(handle) if r["Code"] in {"45.0701", "45.0702"}}
        require(classes == {"45.0701": "Geography", "45.0702": "Geographic information science and cartography"},
                "The CIP Canada geography classes changed")
        for level, members in tuition["fields"].items():
            field = [m["id"] for m in members if m["label"] == "Social and behavioural sciences, and legal studies"]
            require(len(field) == 1 and geography[level] == field,
                    f"General Geography is missing its published {level} tuition field")
    tuition_verified = graduate_verified = 0
    for tid in TUITION:
        sid = "statcan-" + tid
        series = {s["coordinate"]: s for s in tuition["series"] if s["sourceId"] == sid}
        pid = tid.replace("-", "")[:8]
        positions = {p: i for i, p in enumerate(tuition["periods"])}
        archive = _cache_path(sources[sid]["downloadUrl"], None, None)
        observed = set()
        with ZipFile(archive) as z, z.open(pid + ".csv") as handle:
            for raw in csv.DictReader(io.TextIOWrapper(handle, encoding="utf-8-sig")):
                if raw["REF_DATE"] not in positions:
                    continue
                coord = raw["COORDINATE"]
                require(coord in series, f"Missing official tuition coordinate {tid}/{coord}")
                i = positions[raw["REF_DATE"]]
                row = series[coord]
                require(tuition["geographies"][row["geo"]]["label"] == raw["GEO"],
                        f"Tuition mapped to another geography at {tid}/{coord}")
                if tid == TUITION[0]:
                    label = ("International" if row["studentStatus"] == "international" else "Canadian") + " " + row["level"]
                    require(raw["Level of study"] == label, f"Wrong national or provincial tuition level at {coord}")
                else:
                    names = {f["id"]: f["label"] for f in tuition["fields"][row["level"]]}
                    require(raw["Field of study"] == names[row["fieldId"]], f"Tuition field correspondence differs at {tid}/{coord}")
                cell = row["points"][i]
                require(row["vector"] == raw["VECTOR"] and raw["SCALAR_FACTOR"] == "units" and
                        raw["UOM"].lower() == tuition["priceBasis"].lower() and
                        (cell["value"], cell["status"], cell["symbol"]) == (official_value(raw), raw["STATUS"], raw["SYMBOL"]),
                        f"Official tuition cell differs at {tid}/{coord}/{raw['REF_DATE']}")
                observed.add((coord, i))
                tuition_verified += 1
        require(observed, f"No original tuition rows read from {tid}")
        for coord, row in series.items():
            for i, pt in enumerate(row["points"]):
                if (coord, i) not in observed:
                    require(pt["value"] is None and pt["flags"], f"Unpublished tuition cell acquired a value at {tid}/{coord}/{i}")
    for years, tid in INCOMES.items():
        h = outcomes["horizons"][years]
        sid, pid = "statcan-" + tid, tid.replace("-", "")[:8]
        field_names = {f["id"]: f["label"] + (f" [{f['classificationCode']}]" if f.get("classificationCode") else "")
                       for f in outcomes["fields"]}
        qualifications = {f["id"]: f["label"] for f in outcomes["qualifications"]}
        original_geo = {str(v["id"]): k for k, v in outcomes["geographies"].items()}
        prefix = ('"' + str(h["cohort"]) + '",').encode()
        # Read selected original field and credential combinations in every published geography.
        observed = set()
        with ZipFile(_cache_path(sources[sid]["downloadUrl"], None, None)) as z, z.open(pid + ".csv") as handle:
            header = next(csv.reader([next(handle).decode("utf-8-sig")]))
            for line in handle:
                if not line.startswith(prefix) or b'"Graduates reporting employment income"' not in line or b'"Total, gender"' not in line:
                    continue
                raw = dict(zip(header, next(csv.reader([line.decode("utf-8")]))))
                g, q, f, gender, age, status, characteristic, measure = raw["COORDINATE"].split(".")
                if q not in {"4", "7", "11"} or f not in {"1", "2", "3", "52"} or status not in {"1", "3"}:
                    continue
                if raw["Age group"] != "15 to 64 years" or raw["Gender"] != "Total, gender" or raw["Characteristics after graduation"] != "Graduates reporting employment income":
                    continue
                group = "international" if raw["Status of student in Canada"] == "International students" else "all"
                require(raw["Status of student in Canada"] in ("International students", "Canadian and international students"), "Wrong student status filter")
                label = outcomes["geographies"][original_geo[g]]["label"]
                require((label == raw["GEO"] or (original_geo[g] == "TE" and raw["GEO"] == "Territories")) and
                        raw["Educational qualification"] == qualifications[q] and raw["Field of study"] == field_names[f],
                        f"Graduate source label or geography differs at {tid}/{raw['COORDINATE']}")
                key = ".".join([original_geo[g], q, f, group])
                name = "count" if raw["Graduate statistics"] == "Number of graduates" else "median"
                require(raw["UOM"].lower() == ("number" if name == "count" else h["priceBasis"].lower()) and
                        raw["SCALAR_FACTOR"] == "units", f"Graduate unit or multiplier differs: {tid}/{key}/{name}")
                cell = h["cells"][key]
                require((cell[name], cell[name + "Status"]) == (official_value(raw), raw["STATUS"]),
                        f"Original graduate cell differs: {tid}/{key}/{name}")
                observed.add((key, name))
        require(len(observed) >= 100, f"Too few original graduate checks at horizon {years}")
        graduate_verified += len(observed)
    print(f"Statistics Canada originals confirmed {tuition_verified:,} tuition observations and {graduate_verified:,} graduate measures. "
          f"The TLAC guide also confirmed {len(restricted)} explicitly graduate-only listed classes.")
