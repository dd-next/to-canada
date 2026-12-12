"""Build the police-reported Crime Severity Index supplement from StatCan UCR tables."""
import argparse
import csv
import hashlib
import io
import json
import math
import re
import sys
import tempfile
import zipfile
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from common.fetch import ROOT, fetch, fetch_json, meta_for, now_iso

DATA = ROOT / "src/data"
OUTPUT = DATA / "crime-severity.json"
SERVICES = DATA / "police-services.json"
CATALOG = "https://www150.statcan.gc.ca/t1/wds/rest/getAllCubesListLite"
MAIN = "35100026"
CANADA = "2021A000011124"
PR = "2021A0002"
METRO = "2021A0035"
POLICE = "2021A0025"
# Reviewed notes and corrections in the July 2026 edition. A new note can change
# the comparability window even when the CSV columns and series IDs stay intact.
NOTES = {
    MAIN: "cd3569f91cd67aca", "35100061": "aa7c997048a657e1",
    "35100063": "f340671538405f80", "35100064": "80a80e6d6eb58789",
    "35100186": "8359c1c5e44794a8", "35100187": "61d634d06e57520a",
    "35100188": "385ba3f3e56b20a8", "35100189": "e1da4c2ea7c33054",
    "35100190": "7b4dde1f8faa209b",
}
PROVINCES = {
    "35100061": ["47"], "35100063": ["59"], "35100064": ["60", "61", "62"],
    "35100186": ["10", "11", "12", "13"], "35100187": ["24"],
    "35100188": ["35"], "35100189": ["46"], "35100190": ["48"],
}
INDICES = ["Crime severity index", "Violent crime severity index", "Non-violent crime severity index"]
STATS = INDICES + ["Percent change in " + name.lower() for name in INDICES]


def require(valid, message):
    if not valid:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def geography():
    """Reuse the reviewed census links only to identify the corresponding UCR series."""
    places, metros = {}, {}
    for place in read(ROOT / "public/data/places.json"):
        geo = place["geo"]
        csd = geo["principalCsd"]["id"]
        places[place["id"]] = csd
        cma = geo.get("cma", {})
        if cma.get("level") == "cma":
            number = cma["id"]
            require(cma["dguid"] == "2021S0503" + number, f"Unexpected CMA code for {csd}")
            metros[csd] = METRO + (number if number == "505" else csd[:2] + number)
    hierarchy = read(DATA / "municipal-rents.json")["byCsd"]
    for p in read(DATA / "municipalities.json"):
        csd = p["csduid"]
        places[p["id"]] = csd
        ref = hierarchy.get(csd)
        if ref and re.fullmatch(r"2021S0503\d{3}", ref["censusDguid"]):
            require(p["province"] == ref["province"], f"Wrong province for {csd}")
            metros[csd] = METRO + csd[:2] + ref["censusDguid"][-3:]

    # These links expose the named service as a separate context option on a
    # profile. They are never used to create a municipal observation.
    services = {}
    with (HERE / "police-services.csv").open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            csd, service = row["csduid"], row["serviceDguid"]
            require(places[row["placeId"]] == csd and csd not in services, f"Invalid profile {csd}")
            require(re.fullmatch(POLICE + csd[:2] + r"\d{3}", service)
                    and row["serviceLabel"].endswith("[" + service[-5:] + "]"), f"Invalid service {service}")
            services[csd] = (service, row["serviceLabel"])
    require(len({s for s, _ in services.values()}) == len(services), "Repeated police service")
    return places, metros, services


def value(row, is_change):
    require(row["UOM"] == ("Percent" if is_change else "Index") and row["SCALAR_FACTOR"] == "units"
            and not row["TERMINATED"] and row["SYMBOL"] in ("", "r"), "Unexpected UCR unit or status")
    status = row["STATUS"]
    if status in ("..", "...", "x", "X", "F"):
        return None
    require(not status, f"Review StatCan quality code {status}")
    number = float(row["VALUE"])
    require(math.isfinite(number) and number >= (-100 if is_change else 0), "Invalid CSI value")
    return number


def parse_table(path, table, edition, years, wanted):
    values, names = {}, {}
    with zipfile.ZipFile(path) as z:
        metadata = z.read(f"{table}_MetaData.csv").decode("utf-8-sig").replace("\r\n", "\n")
        cube = next(csv.DictReader(io.StringIO(metadata)))
        require(cube["Product Id"] == table and cube["Cube Title"] == edition["cubeTitleEn"]
                and cube["End Reference Period"] == f"{years[-1]}-01-01"
                and cube["Frequency"] == "Annual", f"{table} edition mismatch")
        notes = metadata.split('"Note ID",Note\n', 1)[1]
        digest = hashlib.sha256(notes.encode()).hexdigest()[:16]
        require(digest == NOTES[table], f"{table} changed footnotes ({digest}). Review coverage and breaks.")
        with z.open(f"{table}.csv") as raw:
            stream = io.TextIOWrapper(raw, encoding="utf-8-sig")
            for row in csv.DictReader(stream):
                dguid = row["DGUID"]
                if dguid not in wanted or row["Statistics"] not in STATS:
                    continue
                year, stat = int(row["REF_DATE"]), STATS.index(row["Statistics"])
                if year not in years or (stat >= 3 and year != years[-1]):
                    continue
                key = (dguid, year, stat)
                require(key not in values, f"{table} duplicate cell {key}")
                require(names.setdefault(dguid, row["GEO"]) == row["GEO"], f"Name changed for {dguid}")
                values[key] = value(row, stat >= 3)

    # Missing rows fail the run. Explicit unavailable cells remain gaps.
    result = {}
    for dguid in sorted(wanted):
        require(dguid in names, f"{table} omitted {dguid}")
        points = [[values[dguid, year, i] for i in range(3)] for year in years]
        change = [values[dguid, years[-1], i] for i in range(3, 6)]
        if dguid == POLICE + "47756":  # Rural northern Saskatchewan, note 25
            points = [p if y >= 2023 else [None] * 3 for y, p in zip(years, points)]
        result[dguid] = dict(name=names[dguid], points=points, change=change)
    return result


def validate(snapshot, records):
    places, metros, services = geography()
    years = snapshot["years"]
    require(years == list(range(years[-1] - 5, years[-1] + 1)) and years[0] >= 2020, "Invalid UCR window")
    require(snapshot["metroByCsd"] == metros and len(metros) == 38, "Unexpected policing CMAs")
    require(snapshot["serviceByCsd"] == {k: v[0] for k, v in services.items()}, "Wrong police links")
    require(set(snapshot["tables"]) == set(NOTES), "Missing table")
    for table, source in snapshot["tables"].items():
        require(years[-1] < date.fromisoformat(source["released"]).year
                and source["released"] <= source["retrieved"] <= snapshot["checked"]
                and re.fullmatch("[0-9a-f]{64}", source["sha256"]), f"{table} invalid provenance")
    required = {CANADA, METRO + "24505", METRO + "35505", *metros.values(), *(PR + s[:2] for s in places.values())}
    areas = snapshot["areas"]
    require(set(areas) == required, "Missing national, provincial or policing CMA rows")
    require(records.keys() == {s for s, _ in services.values()}, "Missing police service")
    for csd, (service, label) in services.items():
        row = records[service]
        require(row["name"] == label and csd[:2] in PROVINCES[row["table"]], f"Changed service {service}")
    for dguid, row in (areas | records).items():
        points = row["points"]
        require(len(points) == len(years) and all(len(p) == 3 for p in points)
                and len(row["change"]) == 3, f"Malformed UCR series {dguid}")
        require(all(n is None or (math.isfinite(n) and n >= 0) for p in points for n in p), "Invalid index")
        require(all(n is None or (math.isfinite(n) and n >= -100) for n in row["change"]), "Invalid change")
        require(all(v is not None for v in points[-1] + row["change"]), f"Review loss of coverage for {dguid}")
        for i, change in enumerate(row["change"]):
            base = points[-2][i]
            # The source publishes percent changes before rounding its indices.
            require(base and abs((points[-1][i] / base - 1) * 100 - change) < 0.1,
                    f"Check one-year change for {dguid}, {INDICES[i]}")


def build():
    places, metros, services = geography()
    releases = {str(r["productId"]): r for r in fetch_json(CATALOG, max_age_days=0)
                if str(r["productId"]) in NOTES}
    latest = int(releases[MAIN]["cubeEndDate"][:4])
    years = list(range(latest - 5, latest + 1))
    regions = {PR + csd[:2] for csd in places.values()}
    tables, records = {}, {}
    for table in NOTES:
        edition = releases[table]
        require(edition["cubeEndDate"][:4] == str(latest) and "3302" in edition["surveyCode"]
                and edition["cubeTitleEn"].startswith("Crime severity index"), f"Unexpected edition of {table}")
        url = f"https://www150.statcan.gc.ca/n1/tbl/csv/{table}-eng.zip"
        path = fetch(url, max_age_days=0)
        meta = meta_for(path)
        tables[table] = dict(title=edition["cubeTitleEn"], released=edition["releaseTime"][:10],
                             retrieved=meta["retrievedAt"][:10], sha256=meta["sha256"])
        if table == MAIN:
            wanted = {CANADA, *regions, *metros.values(), METRO + "24505", METRO + "35505"}
            areas = parse_table(path, table, edition, years, wanted)
        else:
            group = PROVINCES[table]
            ids = {dguid for csd, (dguid, _) in services.items() if csd[:2] in group}
            rows = parse_table(path, table, edition, years, ids | {PR + code for code in group})
            for code in group:
                require(rows[PR + code] == areas[PR + code], f"Inconsistent provincial series for {code}")
            for dguid in sorted(ids):
                records[dguid] = dict(table=table, **rows[dguid])
    snapshot = dict(checked=now_iso()[:10], years=years, tables=tables, metroByCsd=metros,
                    serviceByCsd={k: v[0] for k, v in services.items()}, areas=areas)
    validate(snapshot, records)
    return snapshot, records


def refresh():
    snapshot, records = build()
    if OUTPUT.exists():
        prior = read(OUTPUT)
        require(snapshot["years"][-1] >= prior["years"][-1] and all(
            snapshot["tables"][table]["released"] >= old["released"] for table, old in prior["tables"].items()
        ), "Publisher returned an older edition")
    # Stage both files only after all nine archives and geography checks pass.
    with tempfile.TemporaryDirectory(dir=DATA) as staging:
        for path, obj in ((SERVICES, records), (OUTPUT, snapshot)):
            (Path(staging) / path.name).write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        for path in (SERVICES, OUTPUT):
            (Path(staging) / path.name).replace(path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument("--refresh", action="store_true")
    actions.add_argument("--online", action="store_true", help="Compare every published series with the official files")
    args = parser.parse_args()
    if args.refresh:
        refresh()
    data, police = read(OUTPUT), read(SERVICES)
    validate(data, police)
    if args.online:
        current, respondents = build()
        for name in ("years", "areas", "metroByCsd", "serviceByCsd"):
            require(data[name] == current[name], f"Updated {name}")
        require(police == respondents, "Updated service data")
        for pid, info in data["tables"].items():
            require(info["released"] == current["tables"][pid]["released"], f"New release for {pid}")
    print(f'Checked {len(data["metroByCsd"])} policing CMA links and {len(police)} police services.')
