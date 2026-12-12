"""Cross-file checks for the published Study snapshot."""
from collections import defaultdict
from datetime import date
import json
import sys
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.contract import ROOT


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(directory, places, metrics, observations, manifest):
    def read(name):
        key = f"study/{name}.json"
        require(key in manifest["files"], f"{key} missing from manifest")
        file = directory / key
        require(file.stat().st_size == manifest["files"][key]["bytes"], f"{key} size differs from manifest")
        return json.loads(file.read_text(encoding="utf-8"))

    sources = {s["id"]: s for s in json.loads((directory / "sources.json").read_text())}
    from common.contract import validate as check_contract
    from geo.popest import CSD_SID
    from study import detailed_fields, dli, municipal
    extra = {p["id"]: p for p in municipal.places()}
    require(not extra.keys() & places.keys(), "Overlapping Study profile IDs")
    places = {**places, **extra}
    supplemental = read("municipal")
    require(not check_contract("observations", supplemental), "Bad supplemental Study observations")
    require({(o["placeId"], o["metricId"]) for o in supplemental} ==
            {(pid, mid) for pid in extra for mid, m in metrics.items() if m["category"] == "study"},
            "Missing or unexpected municipal Study observation")
    for o in supplemental:
        require(o["geo"] == extra[o["placeId"]]["geo"]["principalCsd"] and o["sourceId"] in sources,
                "Municipal Study CSD or source mismatch")
    observations = [*observations, *supplemental]
    bundle = read("schools")
    schools = bundle["schools"]
    sid = bundle["sourceId"]
    require(sid in sources and bundle["sourceUpdated"] == sources[sid]["releaseDate"], "DLI edition/source mismatch")
    date.fromisoformat(bundle["sourceUpdated"])
    require(schools and len({s["dliNumber"] for s in schools}) == len(schools), "School DLI numbers must be unique")
    report = read("match-report")
    require(report["summary"]["pgwpDliNumbers"] == sum(s["pgwpListed"] for s in schools),
            "PGWP school count differs from the matching report")
    alternatives = {(r["province"], r["city"]): r["candidatePlaceIds"] for r in report["ambiguousCities"]}
    for r in report["unresolvedCities"]:
        alternatives[(r["province"], r["city"])] = [pid for pid, p in places.items() if p["province"] == r["province"]]
    totals, listed, csd_places = defaultdict(set), defaultdict(set), defaultdict(set)
    possible_all, possible_listed = defaultdict(set), defaultdict(set)
    for school in schools:
        campuses = school["campuses"]
        number = school["dliNumber"]
        require(campuses and school["pgwpListed"] == any(c["pgwpListed"] for c in campuses), f"{number}: inconsistent listing")
        require(school["sourceUpdated"] == bundle["sourceUpdated"] and school.get("retrievedAt"), f"{number}: missing provenance")
        for c in campuses:
            require(c["pgwpListed"] == dli.pgwp_listed(c["pgwpPrograms"]), f"{number}: inconsistent campus listing")
            for program in c["pgwpPrograms"]:
                url = program.get("url")
                require(not url or (urlparse(url).scheme == "https" and urlparse(url).hostname == "www.canada.ca"),
                        f"{number}: program link is outside the source directory")
            pid = c["placeId"]
            if pid is None:
                for candidate in alternatives.get((c["province"], c["city"]), []):
                    possible_all[candidate].add(number)
                    if c["pgwpListed"]:
                        possible_listed[candidate].add(number)
                continue
            require(pid in places and c["province"] == places[pid]["province"], f"{number}: campus/place province mismatch")
            if pid in extra:
                require(c["csdId"] == extra[pid]["geo"]["principalCsd"]["id"], f"{number}: campus/CSD mismatch")
            if c["csdId"]:
                csd_places[c["csdId"]].add(pid)
            totals[pid].add(number)
            if c["pgwpListed"]:
                listed[pid].add(number)
    require(all(len(ids) == 1 for ids in csd_places.values()), "A campus CSD maps to two places")
    for mid, by_place, possible in [("study_dli_count", totals, possible_all), ("study_dli_pgwp_count", listed, possible_listed)]:
        require(metrics[mid]["higherIs"] == "neutral" and metrics[mid]["category"] == "study", f"Invalid metric {mid}")
        local = [o for o in observations if o["metricId"] == mid]
        require(len(local) == len(places) and {o["placeId"] for o in local} == set(places), f"{mid}: incomplete place coverage")
        for o in local:
            pid = o["placeId"]
            g = places[pid]["geo"]
            expected_geo = g.get("cmaPart") or g.get("cma") or g["principalCsd"]
            require((o["geo"]["level"], o["geo"]["id"]) == (expected_geo["level"], expected_geo["id"]),
                    f"{mid}/{pid}: not the place's measured geography")
            require(o["period"] == bundle["sourceUpdated"] and o["sourceId"] == sid, f"{mid}/{pid}: missing source or date")
            count = len(by_place[pid])
            uncertain = possible[pid] - by_place[pid]
            expected = None if count == 0 and uncertain else count
            require(o["value"] == expected, f"{mid}/{pid}: wrong distinct DLI count or unsupported zero")
            if expected is None:
                require(bool(o.get("flags")), f"{mid}/{pid}: missing count has no reason")
    require(metrics["study_dli_pgwp_count"].get("mapLayer"), "Missing DLI map layer")
    require(all(listed[pid] <= totals[pid] for pid in places), "Listed campus count exceeds all DLIs")
    fields = read("pgwp-fields")
    occupations = read("occupation-fields")
    validate_fields(directory, fields, occupations, report["fields"], sources)
    details = read("detailed-fields")
    detailed_fields.validate(details, occupations["byNoc"])
    require(details["sourceId"] in sources, "Missing four-digit field source")
    from study import cost_checks
    cost_checks.validate(read("tuition"), read("outcomes"), read("student-budget"), fields, sources, report)
    from study import permit_checks
    permits = read("permits")
    local = municipal.unpack(permits["municipal"])
    require(set(local) == set(extra) and not set(local) & set(permits["byPlace"]), "Wrong municipal permit scope")
    permits["byPlace"].update(local)
    for pid, flow in local.items():
        pop = flow["population"]
        require(flow["geo"] == extra[pid]["geo"]["principalCsd"] and pop["sourceId"] == CSD_SID,
                f"{pid}: missing municipal population provenance")
        observations.append({**pop, "placeId": pid, "metricId": "pop_estimate", "geo": flow["geo"]})
    permit_checks.validate(permits, bundle["sourceUpdated"], places, metrics, observations, sources,
                           json.loads((directory / "insights/international-students.json").read_text()))
    require(report["permits"].get("coverage") == permits["coverage"], "Public permit matching report differs from permit coverage")
    history = permits["historicalCoverage"]
    require(history == report["permits"]["historicalCoverage"] and history["firstMonth"] == permits["months"][0]
            and history["lastMonth"] == permits["months"][-1], "Historical permit coverage period or matching report differs")
    policies = read("policies")
    require(bool(policies) and len({claim["id"] for claim in policies}) == len(policies), "Duplicate or empty policy claims")
    for claim in policies:
        require(claim["sourceId"] in sources and claim["quotes"] and claim["url"] == sources[claim["sourceId"]]["url"],
                f"{claim['id']}: missing policy evidence")
        require((date.fromisoformat(claim["reviewDue"]) - date.fromisoformat(claim["checkedAt"])).days == 90,
                f"{claim['id']}: incorrect review due date")


def validate_fields(directory, fields, census, report, sources):
    import re
    from collections import Counter
    from study import fields as ircc, occupation_fields

    rows = fields["rows"]
    codes = {r["cip"] for r in rows}
    require(rows and fields["sourceUpdated"] == sources[fields["sourceId"]]["releaseDate"], "Incorrect IRCC field edition")
    require(fields["geo"]["level"] == "country" and fields["period"] == fields["sourceUpdated"],
            "IRCC list lacks its national geography or edition")
    require(report["sourceRows"] == len(rows) and report["uniqueCodes"] == len(codes), "IRCC field totals differ from matching report")
    digest = ircc.verify_inventory(fields["sourceUpdated"], rows, ircc.previous_snapshot())
    require(fields.get("membershipSha256") == report.get("membershipSha256") == digest,
            "IRCC membership digest differs from the field list or matching report")
    unknown = {r["cip"] for r in rows if r["series"] is None or r["subseries"] is None}
    require(unknown == set(report["unclassifiedCodes"]), "Unclassified CIP codes differ from matching report")
    require(Counter(r["category"] for r in rows) == report["rowsByCategory"], "Incorrect IRCC field category counts")
    for r in rows:
        require(re.fullmatch(r"\d{2}\.\d{4}", r["cip"]) and r["category"] and r["title"], "Missing IRCC field identity")
        if r["series"] is not None:
            require(r["cip"].startswith(r["series"]["code"]) and r["series"]["title"], "Invalid CIP series")
        if r["subseries"] is not None:
            require(r["cip"].startswith(r["subseries"]["code"]) and r["subseries"]["title"], "Invalid CIP subseries")
        for text_key, windows_key in (("studyPermitEligibility", "studyPermitWindows"), ("pgwpEligibility", "pgwpWindows")):
            require(bool(r[text_key]), "Missing original IRCC application condition")
            for window in r[windows_key] or []:
                date.fromisoformat(window["date"])
                require(window["relation"] in ("before", "after"), "Unexpected IRCC date window")
    nocs = json.loads((directory / "occupations.json").read_text())
    require(census["sourceId"] in sources and str(census["period"]) == "2021" and census["geo"]["level"] == "country",
            "Census slice lacks its Canadian geography, period or source")
    occupation_fields.validate_noc_inventory(census, nocs)
    for noc, groups in census["byNoc"].items():
        for credential in ("college", "bachelors"):
            group = groups[credential]
            total, series = group["total"], group["series"]
            require(len({s["code"] for s in series}) == len(series), f"{noc}/{credential}: duplicate Census series")
            for s in series:
                require(total and s["count"] >= 25 and 1 <= s["share"] <= 100, f"{noc}/{credential}: invalid count or share")
                require(abs(s["share"] - 100 * s["count"] / total) < 0.00011, f"{noc}/{credential}: incorrect share denominator")
                lo, hi = s["ciLow"], s["ciHigh"]
                require(lo is None or hi is None or 0 <= lo <= hi, f"{noc}/{credential}: invalid count confidence limits")
                require(isinstance(s["cipPrefixes"], list), f"{noc}/{credential}: missing IRCC correspondence")


def verify_field_sources(directory, source_records):
    import csv
    from zipfile import ZipFile
    from common.fetch import _cache_path
    from study.fields import parse_page

    sources = {s["id"]: s for s in source_records}
    fields = json.loads((directory / "study/pgwp-fields.json").read_text())
    date_stamp, raw = parse_page(_cache_path(sources[fields["sourceId"]]["url"], None, None).read_text(encoding="utf-8-sig"))
    keys = ("category", "cip", "title", "studyPermitEligibility", "pgwpEligibility")
    require(fields["sourceUpdated"] == date_stamp and
            [[r[k] for k in keys] for r in raw] == [[r[k] for k in keys] for r in fields["rows"]],
            "Fields differ from the current original five-column IRCC table")
    census = json.loads((directory / "study/occupation-fields.json").read_text())
    archive = _cache_path(sources[census["sourceId"]]["downloadUrl"], None, None)
    targets = {"31301", "33102"}
    observed = set()
    with ZipFile(archive) as z, z.open("98100447.csv") as handle:
        headings = next(csv.reader([next(handle).decode("utf-8-sig")]))
        credentials = {c: next(i for i, v in enumerate(headings) if name in v) for c, name in
                       (("college", ":College, CEGEP or other non-university"), ("bachelors", ":Bachelor's degree or higher"))}
        seen_canada = False
        for line in handle:
            if not line.startswith(b"2021,Canada,"):
                if seen_canada:
                    break
                continue
            seen_canada = True
            if b"25 to 64 years,Total - Gender" not in line or not any(noc.encode() + b" " in line for noc in targets):
                continue
            row = next(csv.reader([line.decode("utf-8")]))
            if row[4:6] != ["25 to 64 years", "Total - Gender"] or not row[3].startswith("51. "):
                continue
            noc = row[7][:5]
            stat = {"Count": "count", "95% confidence interval lower bound, Count": "ciLow",
                    "95% confidence interval upper bound, Count": "ciHigh"}.get(row[6])
            if noc not in targets or not stat:
                continue
            for credential, i in credentials.items():
                cell = next(s for s in census["byNoc"][noc][credential]["series"] if s["code"] == "51")
                require(cell[stat] == int(row[i]), f"Census {noc}/{credential}/51/{stat} disagrees with source")
                observed.add((noc, credential, stat))
            if len(observed) == 12:
                break
    require(len(observed) == 12, "The official Census sample is incomplete")
    print(f"Official field table reconciled: {len(raw)} rows. Twelve original Census counts and confidence bounds verified.")


def verify_sources(directory):
    from common.fetch import _cache_path
    from study import dli
    sources = json.loads((directory / "sources.json").read_text())
    source = next(s for s in sources if s["id"] == "ircc-dli")
    raw = _cache_path(source["downloadUrl"], None, None)
    page = _cache_path(source["url"], None, None)
    _, _, inventory = dli.parse_page(page.read_text(encoding="utf-8"))
    rows = dli.parse_rows(json.loads(raw.read_text(encoding="utf-8-sig")), inventory)
    ids = {r["dliNumber"] for r in rows}
    listed = {r["dliNumber"] for r in rows if r["pgwpListed"]}
    schools = json.loads((directory / "study/schools.json").read_text())["schools"]
    require(ids == {s["dliNumber"] for s in schools}, "DLI numbers differ from official table rows")
    require(listed == {s["dliNumber"] for s in schools if s["pgwpListed"]}, "PGWP directory differs from the official rows")
    verify_field_sources(directory, sources)
    from study import cost_checks
    cost_checks.verify_sources(directory, sources)
    from study import permit_checks
    from study import detailed_fields, municipal
    details = json.loads((directory / "study/detailed-fields.json").read_text())
    verified, _ = detailed_fields.snapshot(json.loads((directory / "study/occupation-fields.json").read_text())["byNoc"], True)
    require(details == verified, "Census four-digit field links differ from the original table")
    flows = json.loads((directory / "study/permits.json").read_text())
    local = municipal.unpack(flows["municipal"])
    for p in municipal.population(municipal.places())[0]:
        require(local[p["placeId"]]["population"]["value"] == p["value"], "Wrong municipal estimate")
    flows["byPlace"].update(local)
    permit_checks.verify_sources(flows, {s["id"]: s for s in sources},
                                 json.loads((directory / "study/match-report.json").read_text())["permits"])
    print(f"Official IRCC table reconciled: {len(rows)} rows, {len(ids)} distinct DLI numbers, {len(listed)} with listed programs")


if __name__ == "__main__":
    import os
    public = Path(os.environ.get("NORTHWARD_APP_DATA", ROOT / "public/data"))
    def load(key):
        return json.loads((public / f"{key}.json").read_text())
    validate(public, {p["id"]: p for p in load("places")}, {m["id"]: m for m in load("metrics")},
             load("observations"), load("manifest"))
    if "--sources" in sys.argv:
        verify_sources(public)
    print("Study checks passed")
