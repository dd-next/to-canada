"""Reconcile the public series, city observations and two original IRCC tables."""
import calendar
from collections import defaultdict
from datetime import date
from math import isclose
from openpyxl import load_workbook

from study.check import require


def index_month(month):
    parsed = date.fromisoformat(month + "-01")
    return parsed.year * 12 + parsed.month - 1


def check_point_quality(point, location=False):
    low, high = point["low"], point["high"]
    suppressed = point["suppressedCells"]
    required = {"rounded", "preliminary"}
    if suppressed:
        required.add("suppressed")
        if high is None or 50 * suppressed > high:
            required.add("use_with_caution")
    if low is None or high is None:
        required.add("not_available")
    if location and (low is None or high is None or 4 * (high - low) > high):
        required.add("partial_coverage")
    require(set(point.get("flags", [])) == required, f"Permit point has inconsistent quality flags: {point}")


def validate(bundle, directory_date, places, metrics, observations, sources, insight):
    months = bundle["months"]
    latest = bundle["latestMonth"]
    require(months and months[0] == "2016-01" and months[-1] == latest
            and all(index_month(b) == index_month(a) + 1 for a, b in zip(months, months[1:])),
            "Non-continuous or incomplete school permit periods")
    require(bundle["directoryDate"] == directory_date, "Missing edition of the current campus geography")
    require(set(places) == set(bundle["byPlace"]), "Incomplete city school permit coverage")
    require({p["province"] for p in places.values()} <= set(bundle["byProvince"]), "Missing provincial permit context")
    source = bundle["sourceId"]
    ids = ("study_permits_12m", "study_permits_per_1000", "study_permits_change")
    for mid in ids:
        require(metrics[mid]["higherIs"] == "neutral" and metrics[mid]["category"] == "study"
                and metrics[mid]["mapLayer"] == (mid == ids[1]), f"{mid}: wrong category or map behavior")
    local = {(o["placeId"], o["metricId"]): o for o in observations if o["metricId"] in (*ids, "pop_estimate")}
    for pid, series in bundle["byPlace"].items():
        monthly, rolling = series["monthly"], series["rolling12"]
        require(len(monthly) == len(rolling) == len(months) and all(r is None for r in rolling[:11]),
                f"{pid}: incomplete permit timeline")
        for i, point in enumerate(monthly):
            for value in (point, rolling[i]):
                if value is None:
                    continue
                check_point_quality(value, location=True)
                require(value["missingCells"] >= 0 and value["suppressedCells"] >= 0, f"{pid}: invalid cell counts")
                if value["low"] is not None and value["high"] is not None:
                    require(0 <= value["low"] <= value["high"], f"{pid}: reversed permit interval")
            if i < 11:
                continue
            window = monthly[i-11:i+1]
            for k in ("low", "high", "exclusiveHigh", "inclusiveLow", "suppressedCells", "missingCells"):
                a = [r[k] for r in window]
                expected = None if None in a else sum(a)
                require(rolling[i][k] == expected, f"{pid}/{months[i]}/{k}: wrong 12-month window")
        for annual in series["annual"].values():
            check_point_quality(annual, location=True)
        year = series["change"]["baselineYear"]
        require(str(year) == "2023" and str(year) in series["annual"], f"{pid}: missing 2023 baseline")
        current = rolling[-1]
        lo, hi = current["low"], current["high"]
        wide = lo is None or hi is None or (hi > 0 and 4 * (hi - lo) > hi)
        require(series["wideRange"] == wide, f"{pid}: incorrect wide-range classification")
        pop = local[pid, "pop_estimate"]
        measured = places[pid]["geo"]
        geo = measured.get("cmaPart") or measured.get("cma") or measured["principalCsd"]
        place_population = series["population"]
        if place_population and place_population["value"] is not None:
            require(place_population["value"] == pop["value"] and place_population["period"] == pop["period"] and
                    place_population["sourceId"] == pop["sourceId"] and pop["geo"]["id"] == geo["id"],
                    f"{pid}: mismatched population geography or year")
        for endpoint in ("low", "high"):
            count = current[endpoint]
            rate = series["per1000"][endpoint]
            denominator = (place_population or {}).get("value")
            if count is None or not denominator:
                require(rate is None, f"{pid}: rate without measured inputs")
            else:
                require(rate is not None and isclose(rate, count * 1000 / denominator, abs_tol=0.00051),
                        f"{pid}: incorrect rate per 1,000")
        for mid, derived in zip(ids, (current, series["per1000"], series["change"])):
            o = local[pid, mid]
            flags = set(o.get("flags", []))
            require(o["value"] == derived["low"] and o.get("bounds") == {k: derived[k] for k in ("low", "high")} and
                    o["period"] == f"{months[-12]} to {latest}" and o["sourceId"] == source and
                    o["geo"]["level"] == geo["level"] and o["geo"]["id"] == geo["id"],
                    f"{pid}/{mid}: wrong lower bound, period, geography or source")
            baseline = series["annual"][str(year)]
            base_lo, base_hi = baseline["low"], baseline["high"]
            wide_baseline = base_lo is None or base_hi is None or (base_hi > 0 and 4*(base_hi-base_lo) > base_hi)
            partial = wide or derived["high"] is None or (mid == ids[2] and wide_baseline)
            require({"preliminary", "rounded"} <= flags and ("partial_coverage" in flags) == partial
                    and (o["value"] is not None or "not_available" in flags), f"{pid}/{mid}: missing permit flags")
        baseline = series["annual"][str(year)]
        for endpoint, base_endpoint in (("low", "high"), ("high", "low")):
            a, b, change = current[endpoint], baseline[base_endpoint], series["change"][endpoint]
            if baseline["low"] and baseline["high"] and lo is not None and hi is not None:
                require(change is not None and isclose(change, (a/b-1)*100, abs_tol=0.00051),
                        f"{pid}: wrong 2023 comparison bound")
            else:
                require(change is None, f"{pid}: unsupported 2023 comparison bound")
        shared = series["multiCampus"]
        require(len({s["dliNumber"] for s in shared}) == len(shared) and all(pid in s["placeIds"] for s in shared),
                f"{pid}: invalid shared-school membership")
    for province, series in bundle["byProvince"].items():
        for point in series["monthly"]:
            check_point_quality(point)
        require(len(series["monthly"]) == len(months) and sources[series["sourceId"]]["latestMonth"] == latest,
                f"{province}: wrong provincial permit period")
    coverage = bundle["coverage"]
    require(coverage["lastMonth"] == latest and coverage["firstMonth"] == months[-12] and coverage["targetPercent"] == 95,
            "Permit coverage uses the wrong window")
    for k in ("low", "high"):
        if coverage["matched"][k] is not None and coverage["national"]:
            require(isclose(coverage["matchedPercent"][k], 100*coverage["matched"][k]/coverage["national"], abs_tol=0.001),
                    f"Incorrect national name-match percentage: {k}")
    require({a["date"] for a in bundle["annotations"]} >= {"2024-01-22", "2024-09-18"} and
            all(a["url"].startswith("https://www.canada.ca/") for a in bundle["annotations"]), "Missing official permit decision dates")
    require(insight["topic"] == "study" and 3 <= len(insight["findings"]) <= 5 and
            all(f.get("calc") and f.get("sourceIds") for f in insight["findings"]), "Missing reproducible study permit findings")


def verify_sources(bundle, records, report):
    from common.fetch import _cache_path
    from immigration.common_i import PROV_NAME

    def raw_rows(sid):
        return load_workbook(_cache_path(records[sid]["downloadUrl"], None, None), read_only=True, data_only=True)

    def original_cell(value):
        if value == "--":
            return 0, 5
        if value in (None, ""):
            return None, None
        n = int(str(value).replace(",", ""))
        return n, n

    def month_columns(heading):
        return [i for i, key in enumerate(heading) if key in calendar.month_abbr[1:]]

    def add(pairs):
        ends = list(zip(*pairs))
        return tuple(None if None in e else sum(e) for e in ends) if ends else (0, 0)

    book = raw_rows(bundle["sourceId"])
    try:
        rows = iter(book.active.values)
        _, _, _, header = [next(rows) for _ in range(4)]
        indices = month_columns(header)
        provinces = {name: code for code, name in PROV_NAME.items()}
        names = {(r["province"], r["administrativeType"], r["workbookName"]): r["dliNumber"]
                 for r in report["matchedInstitutionRows"]}
        matched = defaultdict(list)
        group, blocks, counted = [], [], set()
        for row in rows:
            if len(row) < 3:
                continue
            area, kind, school = row[:3]
            if school:
                group.append((school, add(original_cell(row[i]) for i in indices[-12:])))
            elif kind:
                blocks.append((kind, group))
                group = []
            elif area == "Total":
                national = add(original_cell(row[i]) for i in indices[-12:])
                break
            elif area and area.endswith(" Total"):
                province = provinces.get(area[:-6])
                for kind, group_rows in blocks:
                    for school, bounds in group_rows:
                        key = province, kind, school
                        if key in names:
                            matched[names[key]].append(bounds)
                            counted.add(key)
                blocks = []
        else:
            raise ValueError("IRCC school workbook has no Canadian total")
        require(set(names) == counted and len(indices) == len(bundle["months"]) and
                national == (bundle["coverage"]["national"],) * 2, "National or matched coverage differs from original IRCC monthly cells")
        whole_school = {number: add(rows) for number, rows in matched.items()}
        require(add(whole_school.values()) == tuple(bundle["coverage"]["matched"][k] for k in ("low", "high")),
                "Original matched school volumes differ from the public report")
        shared_count = 0
        for place in bundle["byPlace"].values():
            for item in place["multiCampus"]:
                require(whole_school[item["dliNumber"]] == (item["low"], item["high"]),
                        f"{item['dliNumber']}: shared-school volume differs from original effective-month cells")
                shared_count += 1
    finally:
        book.close()
    provincial = bundle["byProvince"]
    require(set(provincial) == set(provinces.values()), "Expected every province and territory of intended destination")
    book = raw_rows(provincial["ON"]["sourceId"])
    try:
        rows = iter(book.active.values)
        _, _, years, _, header = [next(rows) for _ in range(5)]
        columns = {}
        year = None
        for i, heading in enumerate(header):
            if i < len(years) and str(years[i]).isdigit():
                year = str(years[i])
            if heading in calendar.month_abbr[1:]:
                month = f"{year}-{calendar.month_abbr[:].index(heading):02d}"
                require(month not in columns, f"Repeated provincial period {month}")
                columns[month] = i
        require(set(bundle["months"]) <= set(columns) and max(columns) == bundle["latestMonth"],
                "Original provincial workbook has different monthly coverage")
        indices = [columns[m] for m in bundle["months"]]
        checked = set()
        last = None
        for row in rows:
            if not row:
                continue
            if len(row) >= 2 and row[1] == "Post Secondary":
                last = row
            if isinstance(row[0], str) and row[0].endswith(" Total"):
                area = row[0][:-6]
                if area in provinces:
                    code = provinces[area]
                    series = provincial[code]["monthly"]
                    require(last and [(p["low"], p["high"]) for p in series] == [original_cell(last[i]) for i in indices],
                            f"{code}: series differs from original intended-destination workbook")
                    checked.add(code)
                last = None
        require(checked == set(provinces.values()), "Incomplete direct provincial permit source check")
    finally:
        book.close()
    print(f"Verified 12 original national months, {len(checked)*len(indices)} provincial monthly cells "
          f"and {shared_count} published shared-school volumes.")
