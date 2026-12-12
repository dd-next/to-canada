"""IRCC postsecondary permit holders by school and by province of intended destination."""
from __future__ import annotations

import calendar
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime
import hashlib
import json
from pathlib import Path
import re

from openpyxl import load_workbook

from common.contract import obs
from common.fetch import FetchError, fetch, meta_for
from study import dli, matching
from study.policy import PageText
from study.source_receipts import record_failures, source_input

SOURCE = "ircc-study-permits-dli"
PROV_SOURCE = "ircc-study-permits-province"
DIRECTORY = "ircc-dli"
POPULATION = "statcan-17-10-0148-01"
COUNT, RATE, CHANGE = "study_permits_12m", "study_permits_per_1000", "study_permits_change"
BASELINE = "2023"
WIDE_PERCENT = 25
CAUTION_PERCENT = 10
REVIEWED = Path(__file__).with_name("permit-joins.json")
PUBLISHED_TYPES = {"Public Institution", "Private Institution", "Not Stated"}
MONTHS = list(calendar.month_abbr[1:])
ANNOTATIONS = [
    ("2024-01-22", "IRCC announces a cap on new study permit applications",
     "https://www.canada.ca/en/immigration-refugees-citizenship/news/2024/01/"
     "canada-to-stabilize-growth-and-decrease-number-of-new-international-student-permits-issued-to-approximately-360000-for-2024.html",
     "will set an intake cap on international student permit applications"),
    ("2024-09-18", "IRCC announces a lower study permit intake cap for 2025",
     "https://www.canada.ca/en/immigration-refugees-citizenship/news/2024/09/"
     "strengthening-temporary-residence-programs-for-sustainable-volumes.html",
     "a further reduction in the intake cap on international student study permits for 2025"),
]


@dataclass(frozen=True, slots=True)
class Tally:
    visible: int = 0
    suppressed: int = 0
    missing: int = 0

    def __add__(self, other):
        return Tally(self.visible + other.visible, self.suppressed + other.suppressed, self.missing + other.missing)

    def bounds(self):
        return {"low": None if self.missing else self.visible,
                "high": None if self.missing else self.visible + 5 * self.suppressed,
                "suppressedCells": self.suppressed, "missingCells": self.missing}


ZERO = Tally()
HIDDEN = Tally(suppressed=1)
MISSING = Tally(missing=1)


def cell(value) -> Tally:
    if value is None or value == "":
        return MISSING
    raw = str(value).strip()
    if raw == "--":
        return HIDDEN
    if not re.fullmatch(r"[0-9]+|[1-9][0-9]{0,2}(?:,[0-9]{3})+", raw):
        raise ValueError(f"Unexpected IRCC count {value!r}")
    number = int(raw.replace(",", ""))
    if number % 5:
        raise ValueError(f"IRCC rounding convention changed: {value!r}")
    return Tally(number) if number else ZERO


def month_range(first, last):
    start = datetime.strptime(first, "%Y-%m")
    end = datetime.strptime(last, "%Y-%m")
    return [f"{index // 12:04d}-{index % 12 + 1:02d}"
            for index in range(12 * start.year + start.month - 1, 12 * end.year + end.month)]


def at(row, i):
    return row[i] if i < len(row) else None


@dataclass
class Columns:
    months: list[str]
    years: list[str]
    indices: list[int]

    def values(self, row):
        return tuple(cell(at(row, i)) for i in self.indices)


def columns(years, quarters, headings, first, last):
    """Follow written year/month headings. A partial final year's Total is not an annual count."""
    months, annual = {}, {}
    current = None
    for i in range(max(len(years), len(quarters), len(headings))):
        year = str(at(years, i) or "").strip()
        if re.fullmatch(r"[0-9]{4}", year):
            current = year
        month = at(headings, i)
        quarter = str(at(quarters, i) or "")
        if month in MONTHS:
            key = f"{current}-{MONTHS.index(month) + 1:02d}"
            if not current or key in months:
                raise ValueError(f"Misplaced or duplicate IRCC month heading {key}")
            months[key] = i
        elif re.fullmatch(r"[0-9]{4} Total", quarter):
            if quarter[:4] != current or current in annual:
                raise ValueError(f"Unexpected IRCC annual heading {quarter}")
            annual[current] = i
    expected_months = month_range(first, last)
    expected_years = sorted({m[:4] for m in expected_months if m.endswith("-12") and f"{m[:4]}-01" in months})
    if list(months) != expected_months or set(expected_years) - set(annual):
        raise ValueError("IRCC title, continuous monthly headings and complete calendar totals disagree")
    return Columns(expected_months, expected_years, [*months.values(), *(annual[y] for y in expected_years)])


def check_footer(rows, last, definition=None):
    footer = [r[0] for r in rows if r and isinstance(r[0], str)]
    notes = [t.casefold() for t in footer if t.startswith("Notes:")]
    dates = [datetime.strptime(t.removeprefix("Source: IRCC,").strip(), "%B %d, %Y").date()
             for t in footer if t.startswith("Source: IRCC,")]
    if (len(notes) != 1 or not all(word in notes[0] for word in ("between 0 and 5", "rounded", "preliminary"))
            or len(dates) != 1 or dates[0].strftime("%Y-%m") != last):
        raise ValueError("Incomplete IRCC suppression, rounding, preliminary or source-date footnotes")
    if definition and definition not in notes[0]:
        raise ValueError("The administrative workbook's effective-date definition changed")
    return dates[0].isoformat()


@dataclass
class Workbook:
    columns: Columns
    rows: dict
    national: tuple
    source_date: str


def parse_admin(source_rows):
    rows = iter(source_rows)
    title = next(rows)[0]
    first, last = dli.workbook_period(title)
    years = next(rows)
    if ("post-secondary study permit holders" not in title.lower()
            or years[0] != "Province/Territory, Administrative Type, and Designated Learning Institution Name"):
        raise ValueError("Expected postsecondary administrative DLI workbook dimensions")
    periods = columns(years, next(rows), next(rows), first, last)
    group, provincial, national_types = {}, {}, {}
    result, provinces = {}, set()
    for row in rows:
        area, kind, name = (at(row, i) for i in range(3))
        if name and not area and not kind:
            if name in group:
                raise ValueError(f"Duplicate institution within an IRCC administrative block: {name}")
            group[name] = periods.values(row)
        elif kind in PUBLISHED_TYPES and not area and not name and group and kind not in provincial:
            provincial[kind], group = group, {}
        elif area and area.endswith(" Total") and not kind and not name and provincial and not group:
            location = area.removesuffix(" Total")
            province = dli.PROVINCES.get(location)
            if (not province and location != "Not Stated") or province in provinces:
                raise ValueError(f"Unexpected or duplicate IRCC DLI province {location}")
            provinces.add(province)
            for admin_type, entries in provincial.items():
                for school, counts in entries.items():
                    result[province, admin_type, school] = counts
            provincial = {}
        elif area == "Total" and not kind and not name and not group and not provincial and result:
            national = periods.values(row)
            break
        else:
            raise ValueError(f"Unexpected IRCC DLI detail or subtotal {row[:3]}")
    else:
        raise ValueError("Incomplete IRCC DLI detail before the national total")
    for row in rows:
        area = at(row, 0)
        if not area and not any(row):
            continue
        if area in PUBLISHED_TYPES and area not in national_types:
            national_types[area] = periods.values(row)
        elif area == "Total" and set(national_types) == {k for _, k, _ in result} and periods.values(row) == national:
            break
        else:
            raise ValueError(f"Unexpected IRCC Canadian marginal table row {area!r}")
    else:
        raise ValueError("The second national total is missing or disagrees with the first")
    return Workbook(periods, result, national, check_footer(rows, last, "study permit came into effect"))


def parse_province(source_rows):
    rows = iter(source_rows)
    title = next(rows)[0]
    first, last = dli.workbook_period(title)
    spacer, years = next(rows), next(rows)
    if (any(spacer) or "province/territory of intended destination" not in title.lower()
            or years[0] != "Province/Territory and study level"):
        raise ValueError("Expected IRCC intended-destination province × study level workbook")
    periods = columns(years, next(rows), next(rows), first, last)
    group, result = {}, {}
    levels = {"Secondary or less", "Post Secondary", "Other Studies", "Education level not stated"}
    for row in rows:
        area, level = at(row, 0), at(row, 1)
        if not area and level in levels and level not in group:
            group[level] = periods.values(row)
        elif area and area.endswith(" Total") and not level:
            name = area.removesuffix(" Total")
            if name == "Province/territory not stated":
                group = {}
                continue
            province = dli.PROVINCES.get(name)
            if not province or province in result or "Post Secondary" not in group:
                raise ValueError(f"Missing or ambiguous provincial Post Secondary row in {area}")
            result[province], group = group["Post Secondary"], {}
        elif area == "Total" and not level and not group and set(result) == set(dli.PROVINCES.values()):
            national_all_levels = periods.values(row)
            break
        else:
            raise ValueError(f"Unexpected IRCC study level row {row[:2]}")
    else:
        raise ValueError("Incomplete IRCC provincial study-level table")
    marginals = {}
    for row in rows:
        area = at(row, 0)
        if not area and not any(row):
            continue
        if area in levels and area not in marginals:
            marginals[area] = periods.values(row)
        elif area == "Total - All Canada" and set(marginals) == levels and periods.values(row) == national_all_levels:
            break
        else:
            raise ValueError(f"Unexpected IRCC national study level subtotal {area!r}")
    else:
        raise ValueError("Missing national study level subtotal")
    return Workbook(periods, result, marginals["Post Secondary"], check_footer(rows, last))


def read_workbook(package, kind, parser, source_id):
    name = "administrative-DLI" if kind == "administrative" else "intended-destination"
    with source_input(source_id, dli.PACKAGE_URL, f"The IRCC {name} workbook could not be read and validated."):
        resource = dli.select_resource(package, kind)
        url = dli.official_url(resource["url"], dli.PACKAGE_URL)
        path = fetch(url)
        workbook = load_workbook(path, read_only=True, data_only=True)
        try:
            table = parser(workbook.active.values)
        finally:
            workbook.close()
        first, last = table.columns.months[0], table.columns.months[-1]
        retrieved = meta_for(path)["retrievedAt"]
        title, resource_id = resource["name"], resource["id"]
        modified, licence = package["metadata_modified"], package["license_title"]
    description = (
        "Read institution detail once in provincial administrative blocks. Match names to a DLI within its province. "
        "Sum monthly cells for rolling periods and use published institution totals for full calendar years."
        if kind == "administrative" else
        "Select the published Post Secondary row for each province or territory of intended destination.")
    record = {"id": source_id, "title": title, "publisher": dli.PUBLISHER, "tableId": resource_id,
              "url": dli.PACKAGE_URL, "downloadUrl": url, "releaseDate": modified[:10],
              "datasetModified": modified, "latestMonth": last, "sourceDate": table.source_date,
              "referencePeriod": f"{first} to {last}", "retrievedAt": retrieved,
              "licence": licence, "attribution": "Contains information licensed under the Open "
              "Government Licence – Canada. Source: Immigration, Refugees and Citizenship Canada.",
              "transformations": [description, "Preserve an explicit zero. Bound each suppressed cell at zero to five. "
                                  "Keep missing cells open. All source counts are rounded and preliminary."], "status": "ok"}
    return table, record


def policy_annotations():
    result, sources = [], []
    for date, label, url, quote in ANNOTATIONS:
        written_date = datetime.fromisoformat(date).strftime("%B %d, %Y")
        source_id = f"ircc-study-announcement-{date}"
        with source_input(source_id, url, "The dated IRCC announcement or its reviewed policy wording could not be verified."):
            path = fetch(url, max_age_days=7)
            page = PageText()
            page.feed(path.read_text(encoding="utf-8-sig"))
            body = " ".join(" ".join(page.words).split())
            if written_date not in body or quote not in body:
                raise ValueError(f"The announcement for {date} requires review")
            retrieved = meta_for(path)["retrievedAt"]
        result.append({"date": date, "label": label, "url": url, "sourceId": source_id})
        sources.append({"id": source_id, "title": label, "publisher": dli.PUBLISHER, "url": url,
                        "licence": "Government of Canada website terms and conditions", "releaseDate": date,
                        "referencePeriod": date, "retrievedAt": retrieved,
                        "transformations": ["Verified the published announcement date and wording of the study permit "
                                            "intake decision for a dated chart annotation."], "status": "ok"})
    return result, sources


class PermitEvidenceError(ValueError):
    """A source supporting an actual school match or campus footprint could not be verified."""


def verify_institution_source(source, max_age_days=None):
    retrieved = source["reviewedRetrievedAt"]
    try:
        path = fetch(source["url"], max_age_days=max_age_days)
        metadata = meta_for(path)
        if not metadata.get("retrievedAt"):
            return retrieved, "The official source has no retrieval receipt."
        retrieved = metadata["retrievedAt"]
        if "reviewedSha256" in source:
            if hashlib.sha256(path.read_bytes()).hexdigest() != source["reviewedSha256"]:
                return retrieved, "The official document has changed since its contents were reviewed."
        else:
            page = PageText()
            page.feed(path.read_text(encoding="utf-8-sig"))
            body = " ".join(" ".join(page.words).split())
            if not all(quote in body for quote in source["quotes"]):
                return retrieved, "The official page no longer contains the reviewed evidence."
    except (FetchError, OSError, ValueError) as error:
        status = re.search(r"\bHTTP ([45]\d\d)\b", str(error)) if isinstance(error, FetchError) else None
        reason = f"Official source unavailable (HTTP {status[1]})." if status else "The official source could not be read."
        return retrieved, reason
    return retrieved, None


def institution_sources(reviews, required=()):
    records, failures = [], []
    unknown = set(required) - {s["id"] for s in reviews["sources"]} - {DIRECTORY}
    if unknown:
        raise PermitEvidenceError(f"Required institutional source is missing from the registry: {sorted(unknown)}")
    for source in reviews["sources"]:
        retrieved, error = verify_institution_source(source)
        used = source["id"] in required
        note = f"Institutional evidence reviewed on {reviews['reviewedOn']}."
        if error:
            note += f" Verification failed. {error}"
            if used:
                failures.append({"sourceId": source["id"], "url": source["url"], "reason": error})
        records.append({"id": source["id"], "publisher": source["publisher"], "title": source["title"],
                        "url": source["url"], "retrievedAt": retrieved, "referencePeriod": reviews["reviewedOn"],
                        "licence": "No open-data licence identified in this institutional reference",
                        "transformations": [source["transformation"]], "notes": [note], "permitJoinRequired": used,
                        "status": "partial" if error else "ok"})
    if failures:
        details = " | ".join(f"{f['sourceId']} ({f['url']}): {f['reason']}" for f in failures)
        error = PermitEvidenceError("Study permit join evidence failed. " + details)
        record_failures(error, failures)
        raise error
    return records


@dataclass
class Footprint:
    name: str
    place_ids: set[str]
    exclusive: str | None
    cities: list[str]
    unresolved: list[str]


def footprints(schools, reviews, geography):
    by_number = defaultdict(list)
    for item in reviews:
        by_number[item["dliNumber"]].append(item)
    result = {}
    for school in schools:
        number = school["dliNumber"]
        campuses = school["campuses"]
        locations = {(c["province"], c["city"], c["placeId"], c["matchStatus"]) for c in campuses}
        for review in by_number[number]:
            province = review["province"]
            if not review["reason"] or not any(c["province"] == province and c["sourceCity"] == review["sourceCity"]
                                               and c["campus"] == review["campus"] for c in campuses):
                raise ValueError(f"Review changed campus evidence for {number} at {review['sourceCity']}")
            for city in review["additionalCities"]:
                loc = geography.locate(province, city)
                locations.add((province, city, loc.place_id, loc.status))
        mapped = {pid for _, _, pid, _ in locations if pid}
        unplaced = sorted({f"{city}, {pr}" for pr, city, pid, status in locations
                          if not pid and status in {"unresolved", "ambiguous"}})
        exclusive = next(iter(mapped)) if len(mapped) == 1 and all(pid for _, _, pid, _ in locations) else None
        cities = sorted({f"{city}, {pr}" for pr, city, _, _ in locations})
        result[number] = Footprint(school["name"], mapped, exclusive, cities, unplaced)
    return result


def add_series(left, right):
    return tuple(a + b for a, b in zip(left, right, strict=True))


def sum_series(series, size):
    if not series:
        return (ZERO,) * size
    return tuple(sum(counts, ZERO) for counts in zip(*series, strict=True))


def latest_sum(values, month_count):
    return sum(values[month_count - 12:month_count], ZERO)


def report_volume(counts):
    return {**counts.bounds(), "visible": counts.visible}


def name_coverage(months, national, totals, rows_by_method):
    identified = totals["exact"] + totals["alias"]
    other = totals["unmatched"] + totals["ambiguous"]
    denominator = national.visible if not (national.suppressed or national.missing) else None
    return {"firstMonth": months[0], "lastMonth": months[-1], "months": len(months), "national": denominator,
            "nationalBounds": national.bounds(), "matched": report_volume(identified), "unmatched": report_volume(other),
            "matchedPercent": {"low": 100 * identified.visible / denominator if denominator else None,
                               "high": 100 * (identified.visible + 5 * identified.suppressed) / denominator
                               if denominator and not identified.missing else None}, "targetPercent": 95,
            "rowsByMethod": dict(sorted(rows_by_method.items())),
            "volumeByMethod": {name: report_volume(value) for name, value in sorted(totals.items())}}


def match_rows(admin, matcher):
    matched = {}
    rows_by_method = Counter()
    totals, historical_totals = defaultdict(Tally), defaultdict(Tally)
    unresolved = []
    name_links = []
    size = len(admin.columns.months)
    for (province, kind, name), values in admin.rows.items():
        method, candidates = matcher.match(province, name)
        latest = latest_sum(values, size)
        rows_by_method[method] += 1
        totals[method] += latest
        historical_totals[method] += sum(values[:size], ZERO)
        detail = {"province": province, "workbookName": name, "administrativeType": kind, "method": method}
        if method in {"exact", "alias"}:
            number = candidates[0]
            matched[number] = add_series(matched[number], values) if number in matched else values
            name_links.append({**detail, "dliNumber": number})
        else:
            unresolved.append({**detail, **report_volume(latest), "candidateDliNumbers": candidates})
    coverage = name_coverage(admin.columns.months[-12:], latest_sum(admin.national, size), totals, rows_by_method)
    historical = name_coverage(admin.columns.months, sum(admin.national[:size], ZERO), historical_totals, rows_by_method)
    unresolved.sort(key=lambda r: (-r["visible"], r["province"] or "", r["workbookName"], r["administrativeType"]))
    return matched, coverage, {"unmatchedInstitutionRows": unresolved, "matchedInstitutionRows": name_links,
                               "historicalCoverage": historical}


def period_point(exclusive, inclusive, has_schools=True):
    inside, any_campus = exclusive.bounds(), inclusive.bounds()
    point = {"low": inside["low"] if has_schools else None, "exclusiveHigh": inside["high"] if has_schools else None,
             "inclusiveLow": any_campus["low"] if has_schools else None, "high": any_campus["high"] if has_schools else None,
             "suppressedCells": inclusive.suppressed, "missingCells": inclusive.missing}
    return with_quality(point, school_locations=True)


def wide_range(point):
    lo, hi = point["low"], point["high"]
    return lo is None or hi is None or 100 * (hi - lo) > WIDE_PERCENT * hi


def substantial_suppression(point):
    upper = point["high"]
    return bool(point["suppressedCells"] and (upper is None or 500 * point["suppressedCells"] > CAUTION_PERCENT * upper))


def with_quality(point, *, school_locations=False):
    flags = ["preliminary", "rounded"]
    if point["suppressedCells"]:
        flags.append("suppressed")
    if substantial_suppression(point):
        flags.append("use_with_caution")
    if point["low"] is None or point["high"] is None:
        flags.append("not_available")
    if school_locations and wide_range(point):
        flags.append("partial_coverage")
    return {**point, "flags": flags}


def change_bounds(recent, baseline):
    result = {"low": None, "high": None, "baselineYear": BASELINE}
    if (baseline["low"] is not None and baseline["low"] > 0 and baseline["high"] is not None
            and recent["low"] is not None and recent["high"] is not None):
        result["low"] = 100 * (recent["low"] / baseline["high"] - 1)
        result["high"] = 100 * (recent["high"] / baseline["low"] - 1)
    return result


def population_for(place, observations):
    geo = matching.place_geo(place)
    candidates = [o for o in observations if o["metricId"] == "pop_estimate" and o["placeId"] == place["id"]
                  and all(o["geo"].get(key) == geo.get(key) for key in ("level", "id", "dguid", "vintage"))
                  and re.fullmatch(r"[0-9]{4}", o["period"]) and o["value"] is not None and o["value"] > 0]
    if not candidates:
        sid = "statcan-17-10-0155-01" if geo["level"] == "csd" else POPULATION
        return {"value": None, "period": None, "sourceId": sid}
    latest = max(candidates, key=lambda o: o["period"])
    return {k: latest[k] for k in ("value", "period", "sourceId")}


def place_series(place, periods, matched, footprint, population_observations):
    pid = place["id"]
    included = [n for n in matched if pid in footprint[n].place_ids]
    exclusive = [n for n in included if footprint[n].exclusive == pid]
    size = len(periods.months)
    inside = sum_series([matched[n] for n in exclusive], len(periods.indices))
    all_sites = sum_series([matched[n] for n in included], len(periods.indices))
    points = [period_point(a, b, bool(included)) for a, b in zip(inside, all_sites, strict=True)]
    rolling = [None] * 11
    for i in range(11, size):
        rolling.append(period_point(sum(inside[i-11:i+1], ZERO), sum(all_sites[i-11:i+1], ZERO), bool(included)))
    annual = dict(zip(periods.years, points[size:], strict=True))
    latest = rolling[-1]
    population = population_for(place, population_observations)
    rate = {key: 1000 * latest[key] / population["value"] if latest[key] is not None and population["value"] else None
            for key in ("low", "high")}
    shared = [{"dliNumber": n, "name": footprint[n].name, "placeIds": sorted(footprint[n].place_ids),
               "cities": footprint[n].cities, **with_quality(latest_sum(matched[n], size).bounds())}
              for n in included if n not in exclusive]
    shared.sort(key=lambda s: (-(s["high"] or 0), s["name"], s["dliNumber"]))
    return {"geo": matching.place_geo(place), "monthly": points[:size], "rolling12": rolling,
            "annual": annual, "population": population, "per1000": rate, "change": change_bounds(latest, annual[BASELINE]),
            "wideRange": wide_range(latest), "multiCampus": shared, "exclusiveSchools": len(exclusive),
            "includedSchools": len(included)}


def metrics():
    common = {"category": "study", "higherIs": "neutral", "geoLevel": "cma", "periodType": "period",
              "seasonalAdjustment": "unadjusted", "sourceIds": [SOURCE, DIRECTORY],
              "basis": "Lower bound for matched post-secondary study permits effective at listed school locations",
              "comparabilityNote": "Use the same dated school directory for all years. Residents can study elsewhere. "
              "Exclude open ranges and ranges wider than 25% of the upper bound from place rankings."}
    return [
        {**common, "id": COUNT, "label": "Post-secondary study permits over 12 months", "shortLabel": "Study permits",
         "description": "Lower bound of the latest 12 monthly counts of holders whose permits took effect at "
         "schools with a campus in the area. Renewals are included.", "unit": "count", "decimals": 0, "mapLayer": False},
        {**common, "id": RATE, "label": "Study permits per 1,000 residents (lower bound)",
         "shortLabel": "Permits per 1,000", "description": "Latest 12 months of post-secondary permit holders at "
         "matched schools, divided by the July 1 population estimate for the same area.",
         "sourceIds": [SOURCE, DIRECTORY, POPULATION, "statcan-17-10-0155-01"], "unit": "per_1000", "decimals": 2, "mapLayer": True},
        {**common, "id": CHANGE, "label": "Change in study permits since calendar 2023 (lower bound)",
         "shortLabel": "Study permit change", "description": "Percent change in the latest 12 monthly counts "
         "relative to the published 2023 calendar total. The interval allows for shared campuses in both periods.",
         "unit": "percent", "decimals": 1, "mapLayer": False},
    ]


def observations_for(place, flow, bundle):
    dates = bundle["coverage"]
    first, last = dates["firstMonth"], dates["lastMonth"]
    period = f"{first} to {last}"
    latest = flow["rolling12"][-1]
    baseline = flow["annual"][BASELINE]
    edition = bundle["directoryDate"]
    result = []
    for metric, value in ((COUNT, latest), (RATE, flow["per1000"]), (CHANGE, flow["change"])):
        flags = ["rounded", "preliminary"]
        inputs = [latest, baseline] if metric == CHANGE else [latest]
        if any(p["suppressedCells"] for p in inputs):
            flags.append("suppressed")
        if any(substantial_suppression(p) for p in inputs):
            flags.append("use_with_caution")
        if any(wide_range(p) for p in inputs) or value["high"] is None:
            flags.append("partial_coverage")
        if value["low"] is None:
            flags.append("not_available")
        if metric == RATE:
            pop = flow["population"]
            detail = (f"Population estimate for the same geography in {pop['period']}: {pop['value']:,.0f}."
                      if pop["value"] else "A population estimate at this geography is unavailable.")
        elif metric == CHANGE:
            detail = f"The comparison uses IRCC's published calendar {BASELINE} school totals."
        else:
            detail = "A person with a renewed permit can contribute in more than one month."
        observation = obs(place["id"], metric, value["low"], period, flow["geo"], SOURCE, flags,
                          f"Lower bound for matched schools. School locations from the {edition} DLI list are "
                          f"applied to all years. {detail}")
        observation.update({"bounds": {k: value[k] for k in ("low", "high")}, "firstMonth": first,
                            "lastMonth": last, "directoryDate": edition})
        if metric == RATE:
            observation["population"] = flow["population"]
        if metric == CHANGE:
            observation["comparison"] = {"baselineYear": BASELINE, "baseline": baseline, "latest": latest}
        result.append(observation)
    return result


def insights(bundle, retrieved, insight_ids=None):
    ids = [pid for pid in bundle["byPlace"] if insight_ids is None or pid in insight_ids]
    national = bundle["national"]
    coverage = bundle["coverage"]
    first, last = coverage["firstMonth"], coverage["lastMonth"]
    period = f"{first} to {last}"
    baseline = national["annual"][BASELINE]
    recent = coverage["national"]
    if not recent or baseline["low"] != baseline["high"] or not baseline["low"]:
        raise ValueError("Published national endpoints for the permit insight are unavailable")
    annual = baseline["low"]
    change = 100 * (recent / annual - 1)
    findings = [
        {"id": "national-periods", "kind": "calculation",
         "headline": f"Canada’s latest 12 monthly counts total {recent:,}, compared with {annual:,} in calendar {BASELINE}",
         "detail": f"Across Canada, the rolling sum for {period} was {abs(change):.1f}% "
         f"{'below' if change < 0 else 'above'} the published {BASELINE} calendar count. Renewals are included. "
         "A person can appear in more than one month of the rolling sum.",
         "stat": {"value": recent, "unit": "count", "label": "Canada, rolling sum of monthly permit holders", "period": period},
         "calc": f"Sum the Canadian Total in the administrative workbook from {first} through {last}. "
         f"Percentage change = 100 × ({recent} / {annual} − 1) using the published {BASELINE} Total column.",
         "sourceIds": [SOURCE], "placeIds": []},
        {"id": "name-coverage", "kind": "calculation",
         "headline": f"Visible counts at matched schools account for {coverage['matchedPercent']['low']:.1f}% of the national total",
         "detail": f"Over {period}, {coverage['matched']['visible']:,} visible permits matched a directory institution "
         f"and {coverage['unmatched']['visible']:,} were in rows without a unique match. IRCC rounds school and "
         "national cells separately. Each suppressed cell contributes between zero and five additional permits.",
         "calc": f"100 × {coverage['matched']['visible']} visible matched school counts / {recent} published "
         f"national monthly permits, {period}. Join by unique normalized name and province or reviewed alias.",
         "sourceIds": [SOURCE, DIRECTORY], "placeIds": []},
    ]
    published = [(s["monthly"][-1]["low"], p) for p, s in bundle["byProvince"].items()
                 if s["monthly"][-1]["low"] is not None and s["monthly"][-1]["low"] == s["monthly"][-1]["high"]]
    if published:
        largest, province = max(published)
        province_name = next(name for name, code in dli.PROVINCES.items() if code == province)
        findings.append({"id": "provincial-destination", "kind": "calculation",
                         "headline": f"{province_name} was the largest reported provincial destination in {last}",
                         "detail": f"IRCC recorded {largest:,} post-secondary permit holders with {province_name} as "
                         "their intended destination in that month. The city series uses the school’s location.",
                         "stat": {"value": largest, "unit": "count", "label": f"Intended destination in {province_name}", "period": last},
                         "calc": f"Compare the published Post Secondary values across the 13 provincial/territorial "
                         f"intended-destination blocks for {last} and take the largest published value ({largest}).",
                         "sourceIds": [PROV_SOURCE], "placeIds": []})
    # Use the named, geographically documented college as an example whenever it has a reported flow.
    chosen = next((s for s in bundle["byPlace"].get("kitchener-waterloo", {}).get("multiCampus", [])
                   if s["dliNumber"] == "O19376158572" and s["low"] is not None and s["high"] is not None), None)
    if chosen:
        amount = f"{chosen['low']:,}" if chosen["low"] == chosen["high"] else f"{chosen['low']:,}–{chosen['high']:,}"
        findings.append({"id": "shared-conestoga", "kind": "calculation",
                         "headline": f"Conestoga College contributes up to {chosen['high']:,} to Kitchener–Waterloo’s upper bound",
                         "detail": f"The college’s whole-school volume is {amount} over {period}. Its campuses include "
                         "Kitchener, Waterloo and Milton in the Toronto metropolitan area. IRCC supplies no split among "
                         f"these campuses. Campus locations from the {bundle['directoryDate']} list are applied to all years.",
                         "calc": f"Sum {first} through {last} for workbook records matched to {chosen['dliNumber']}, "
                         f"using zero to five per suppressed cell. Include its upper bound of {chosen['high']} once in "
                         "each area with a listed campus and exclude the college from those areas’ exclusive lower counts.",
                         "sourceIds": [SOURCE, DIRECTORY], "placeIds": [pid for pid in chosen["placeIds"] if pid in ids], "metricId": RATE})
    note = ("Canadian administrative workbook, all post-secondary study permit holders by month permits took effect. "
            "Counts include renewals and are rounded and preliminary.")
    chart = {"id": "national-monthly-permits", "type": "line", "title": "Canadian post-secondary permit holders by effective month",
             "unit": "count", "series": [{"id": "canada", "label": "Canada", "points": [
                 {"x": m, "y": c["low"] if c["low"] == c["high"] else None, "f": c["flags"]}
                 for m, c in zip(bundle["months"], national["monthly"], strict=True)]}],
             "sourceIds": [SOURCE], "dataNote": note, "notes": note, "annotations": bundle["annotations"]}
    return [{"id": "international-students", "topic": "study", "title": findings[0]["headline"],
             "question": "How have study permit flows changed, and how confidently can a permit be assigned to a city?",
             "dek": f"Monthly post-secondary permit holders from {bundle['months'][0]} through {last}, with city ranges "
             "based on listed school campuses and provincial context by intended destination.",
             "findings": findings, "charts": [chart], "relatedPlaceIds": ids,
             "sourceIds": [SOURCE, DIRECTORY, PROV_SOURCE], "computedAt": retrieved,
             "interpretation": ["People can live outside their school’s metropolitan area. The counts reflect the "
                                "effective dates of permits, including renewals."],
             "methodology": ["The annual Canadian baseline is IRCC’s calendar 2023 total. The latest rolling figure "
                             "sums twelve monthly counts. Each suppressed school cell contributes zero to five.",
                             f"School locations from the {bundle['directoryDate']} DLI list are applied to all years. "
                             "Only schools with wholly local footprints contribute to a place’s exclusive count."],
             "limitations": ["Current school locations can differ from historical campus locations. Unmatched "
                             "institutions and campuses without a known location limit city coverage.",
                             "IRCC’s dated announcements mark decisions. The series alone cannot identify a policy’s effect."]}]


def verify_name_inventory(admin, inventory):
    # Both current workbooks independently list the same province/name keys. A name may occur under several
    # types in either file, so compare distinct keys and count only the administrative file's actual rows.
    names, type_source = inventory
    if type_source["sourceDate"] != admin.source_date:
        raise ValueError("Institution-type and administrative workbooks refer to different IRCC editions")
    if {(p, n) for p, _, n in admin.rows} != {(p, n) for p, n, _ in names}:
        raise ValueError("Administrative and institution-type workbooks disagree on their provincial name inventory")


def build(schools, directory_date, places, population_observations, *, institution_inventory=None, geography=None, insight_ids=None):
    with source_input((SOURCE, PROV_SOURCE), dli.PACKAGE_URL, "The catalogue metadata for the two IRCC permit workbooks could not be verified."):
        metadata = fetch(dli.PACKAGE_API, params={"id": dli.PACKAGE_ID})
        response = json.loads(metadata.read_text(encoding="utf-8"))
        if not response["success"] or response["result"]["id"] != dli.PACKAGE_ID:
            raise ValueError("Unexpected IRCC study permit CKAN package")
        package = response["result"]
    admin, admin_source = read_workbook(package, "administrative", parse_admin, SOURCE)
    provinces, provincial_source = read_workbook(package, "province", parse_province, PROV_SOURCE)
    periods = admin.columns
    with source_input(SOURCE, dli.PACKAGE_URL, "The administrative-DLI workbook is missing required months or the 2023 baseline."):
        if periods.months[0] != "2016-01" or len(periods.months) < 12 or BASELINE not in periods.years:
            raise ValueError("The administrative DLI workbook lacks required periods")
    with source_input((SOURCE, PROV_SOURCE), dli.PACKAGE_URL, "The two IRCC permit workbooks disagree on their edition or monthly coverage."):
        if admin.source_date != provinces.source_date or periods.months != provinces.columns.months[-len(periods.months):]:
            raise ValueError("The DLI and provincial editions cannot be aligned from January 2016 to their latest month")

    inventory = dli.read_types() if institution_inventory is None else institution_inventory
    with source_input((SOURCE, dli.TYPE_ID), dli.PACKAGE_URL, "The two IRCC school workbooks disagree on their edition or institution names."):
        verify_name_inventory(admin, inventory)

    reviewed = json.loads(REVIEWED.read_text(encoding="utf-8"))
    directory_aliases = matching.read_aliases()
    aliases = directory_aliases["institutionNames"] + reviewed["institutionNames"]
    footprint_reviews = reviewed["campusFootprints"]
    name_rows = [{"province": c["province"], "name": c["institutionName"], "dliNumber": s["dliNumber"]}
                 for s in schools for c in s["campuses"]]
    matcher = matching.SchoolNames(name_rows, aliases)
    matched, coverage, report = match_rows(admin, matcher)
    # Determine which joins this edition would use before checking supporting sources. Failure must never
    # silently remove a previously verified school or narrow a matched institution's campus footprint.
    alias_keys = {(r["province"], matching.normalize(r["workbookName"]), r["dliNumber"])
                  for r in report["matchedInstitutionRows"] if r["method"] == "alias"}
    required_evidence = {a["sourceId"] for a in reviewed["institutionNames"]
                         if (a["province"], matching.normalize(a["workbookName"]), a["dliNumber"]) in alias_keys}
    required_evidence.update(r["sourceId"] for r in footprint_reviews if r["dliNumber"] in matched)
    institutional = institution_sources(reviewed, required_evidence)
    if geography is None:
        geography = matching.read_geography(places, directory_aliases)
    footprint = footprints(schools, footprint_reviews, geography)
    by_place = {p["id"]: place_series(p, periods, matched, footprint, population_observations) for p in places}
    size = len(periods.months)
    offset = provinces.columns.months.index(periods.months[0])
    by_province = {p: {"sourceId": PROV_SOURCE, "monthly": [with_quality(v.bounds()) for v in values[offset:offset+size]]}
                   for p, values in provinces.rows.items()}
    national = {"geo": {"level": "country", "id": "CA", "name": "Canada"}, "sourceId": SOURCE,
                "monthly": [with_quality(t.bounds()) for t in admin.national[:size]],
                "annual": {y: with_quality(t.bounds()) for y, t in zip(periods.years, admin.national[size:], strict=True)}}
    totals = defaultdict(Tally)
    unlocated = []
    for number, counts in matched.items():
        f = footprint[number]
        value = latest_sum(counts, size)
        if f.exclusive:
            group = "exclusiveToOnePlace"
        elif f.place_ids:
            group = "sharedOrPartlyLocated"
        elif f.unresolved:
            group = "unresolvedWithoutLocatedCampus"
        else:
            group = "outsideCoveredPlaces"
        totals[group] += value
        if f.unresolved:
            unlocated.append({"dliNumber": number, "name": f.name, "unresolvedCities": f.unresolved,
                              "knownPlaceIds": sorted(f.place_ids), **report_volume(value)})
    coverage["locationVolumes"] = {k: report_volume(v) for k, v in sorted(totals.items())}
    annotations, annotation_sources = policy_annotations()
    bundle = {"sourceId": SOURCE, "sourceUpdated": admin.source_date, "directoryDate": directory_date,
              "retrievedAt": admin_source["retrievedAt"], "months": periods.months, "latestMonth": periods.months[-1],
              "byPlace": by_place, "byProvince": by_province, "national": national, "coverage": coverage,
              "historicalCoverage": report["historicalCoverage"],
              "thresholds": {"widePercentOfUpper": WIDE_PERCENT, "suppressionPercentOfUpper": CAUTION_PERCENT},
              "flags": ["preliminary", "rounded"], "annotations": annotations}
    report.update({"sourceId": SOURCE, "sourceUpdated": admin.source_date, "directoryDate": directory_date,
                   "coverage": coverage, "detailRows": len(admin.rows), "matchedDliNumbers": len(matched),
                   "unresolvedSchoolLocations": unlocated, "partialPlaces": sorted(p for p, f in by_place.items() if f["wideRange"]),
                   "reviewedNameAliases": aliases, "reviewedFootprints": footprint_reviews,
                   "unverifiedEvidenceSources": [s["id"] for s in institutional if s["status"] != "ok"],
                   "reviewedUnmatched": reviewed["reviewedUnmatched"],
                   "notes": ["Percent coverage divides the matched school-row count by the separately rounded national "
                             "monthly total. Upper bounds retain the full suppression interval and may exceed 100%.",
                             "A place range describes matched schools with a located campus. Unmatched names and "
                             "campuses with no verified location remain outside the area sums."]})
    observations = [o for p in places for o in observations_for(p, by_place[p["id"]], bundle)]
    return {"bundle": bundle, "metrics": metrics(), "observations": observations, "sources": [admin_source, provincial_source, *annotation_sources, *institutional],
            "report": report, "insights": insights(bundle, admin_source["retrievedAt"], insight_ids)}
