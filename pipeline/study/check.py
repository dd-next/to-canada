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
    bundle = read("schools")
    schools = bundle["schools"]
    sid = bundle["sourceId"]
    require(sid in sources and bundle["sourceUpdated"] == sources[sid]["releaseDate"], "DLI edition/source mismatch")
    date.fromisoformat(bundle["sourceUpdated"])
    require(schools and len({s["dliNumber"] for s in schools}) == len(schools), "School DLI numbers must be unique")
    report = read("match-report")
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
    policies = read("policies")
    require(bool(policies) and len({claim["id"] for claim in policies}) == len(policies), "Duplicate or empty policy claims")
    for claim in policies:
        require(claim["sourceId"] in sources and claim["quotes"] and claim["url"] == sources[claim["sourceId"]]["url"],
                f"{claim['id']}: missing policy evidence")
        require((date.fromisoformat(claim["reviewDue"]) - date.fromisoformat(claim["checkedAt"])).days == 90,
                f"{claim['id']}: incorrect review due date")


def verify_sources(directory):
    from common.fetch import _cache_path
    sources = json.loads((directory / "sources.json").read_text())
    source = next(s for s in sources if s["id"] == "ircc-dli")
    raw = _cache_path(source["downloadUrl"], None, None)
    rows = json.loads(raw.read_text(encoding="utf-8-sig"))["data"]
    ids = {r["DLI #"].strip() for r in rows}
    listed = {r["DLI #"].strip() for r in rows if r["PGWP"] in ("Yes", "Details")}
    schools = json.loads((directory / "study/schools.json").read_text())["schools"]
    require(ids == {s["dliNumber"] for s in schools}, "DLI numbers differ from official table rows")
    require(listed == {s["dliNumber"] for s in schools if s["pgwpListed"]}, "PGWP directory differs from the official rows")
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
