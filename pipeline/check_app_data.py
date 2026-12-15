"""Focused checks of the app snapshot (public/data) against the contract and raw sources.

Usage (repo root):  python3 -I pipeline/check_app_data.py
    Add --sources for strict integration verification against downloaded raw files.
    Missing raw files fail only that explicit integration mode.
Exit code 1 on any failure. Checks are deliberately few and aimed at facts a
user relies on: units/scales, missing-vs-zero, geography flags, and a sample of
displayed values re-read from the original downloads.
"""
from __future__ import annotations

import json
import os
import re
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common.contract import ROOT  # noqa: E402
from common.standalone import validate as validate_standalone  # noqa: E402

D = Path(os.environ.get("NORTHWARD_APP_DATA", ROOT / "public" / "data"))
VERIFY_SOURCES = "--sources" in sys.argv
fails: list[str] = []
oks: list[str] = []


def check(cond: bool, msg: str) -> None:
    (oks if cond else fails).append(msg)


obs = json.loads((D / "observations.json").read_text())
metrics = {m["id"]: m for m in json.loads((D / "metrics.json").read_text())}
places = {p["id"]: p for p in json.loads((D / "places.json").read_text())}
manifest = json.loads((D / "manifest.json").read_text())

# 1. Not a provisional build
check(manifest.get("provisional") is False, "snapshot is not provisional")
from study.check import validate as validate_study, verify_sources as verify_study_sources
try:
    validate_study(D, places, metrics, obs, manifest)
    if VERIFY_SOURCES:
        verify_study_sources(D)
    oks.append("Study schools, occupation fields, permit ranges, tuition, graduate earnings and policy evidence reconcile")
except (KeyError, OSError, TypeError, ValueError) as error:
    fails.append(f"Study snapshot: {error}")
try:
    validate_standalone(D)
    oks.append("independent Services, LMIA and Jobs snapshots validated when present")
except (AssertionError, KeyError, ValueError) as error:
    fails.append(f"independent feed validation failed: {error}")

from neighbourhoods.check import profile_id, validate as validate_neighbourhoods
neighbourhood_files = {path.relative_to(D).as_posix() for path in (D / "neighbourhoods").glob("*.json")}
listed_neighbourhoods = {file for file in manifest["files"] if file.startswith("neighbourhoods/")}
check(neighbourhood_files == listed_neighbourhoods, "neighbourhood bundles match the manifest")
for file in sorted(neighbourhood_files | listed_neighbourhoods):
    neighbourhood_path = D / file
    city = neighbourhood_path.stem
    if neighbourhood_path.exists():
        try:
            bundle = json.loads(neighbourhood_path.read_text())
            validate_neighbourhoods(bundle)
            check(bundle["placeId"] == city, f"{city} neighbourhood geography matches its file")
            check(profile_id(city) in places, f"{city} neighbourhood parent profile exists")
            check(f"neighbourhoods/{city}.json" in manifest["files"], f"{city} neighbourhoods included in manifest")
        except (AssertionError, KeyError, ValueError) as error:
            fails.append(f"{city} neighbourhood validation failed: {error}")

# 2. Plausible ranges by unit (catches scalar-factor and unit mix-ups)
RANGES = {"CAD_month": (300, 6000), "CAD_hour": (10, 200), "percent": (-100, 100), "degC": (-45, 40),
          "mm": (0, 3500), "cm": (0, 1000), "per_1000": (0, 100), "pp": (-20, 20), "days": (0, 366)}
for o in obs:
    m = metrics[o["metricId"]]
    lo_hi = RANGES.get(m["unit"])
    if m["id"] == "study_permits_change":
        lo_hi = (-100, float("inf"))  # percent change can exceed 100% when the baseline is small
    if m["id"] == "study_permits_per_1000":
        lo_hi = (0, float("inf"))  # school-based flow relative to residents, including renewals
    v = o["value"]
    if v is not None and lo_hi and not (lo_hi[0] <= v <= lo_hi[1]):
        fails.append(f"out-of-range {o['metricId']} {o['placeId']} = {v} {m['unit']}")
oks.append("unit ranges checked")

# 3. Missing stays missing: null values carry a reason; zeros only where zero is meaningful
nulls_without_flag = [o for o in obs if o["value"] is None and not {"suppressed", "not_available", "too_unreliable", "small_sample"}.intersection(o.get("flags", []))]
check(not nulls_without_flag, f"every null has a missing-data reason ({len(nulls_without_flag)} without)")
zero_ok_units = {"days", "pp", "percent", "cm", "mm", "degC"}
# The Study checks reconcile directory counts and observed or bounded permit flows to their source slices.
counted_metrics = {"study_dli_count", "study_dli_pgwp_count", "study_permits_12m", "study_permits_per_1000"}
zeros = [o for o in obs if o["value"] == 0 and metrics[o["metricId"]]["unit"] not in zero_ok_units
         and o["metricId"] not in counted_metrics]
check(not zeros, f"no zero-filled money/count values ({[(o['placeId'], o['metricId']) for o in zeros][:5]})")

check(all(o["sourceId"] in metrics[o["metricId"]]["sourceIds"] for o in obs), "observations cite a declared source for their metric")
checks = json.loads((D / "freshness-checks.json").read_text())
registry = json.loads((D / "sources.json").read_text())
check({c["sourceId"] for c in checks} == {s["id"] for s in registry} and len(checks) == len(registry),
      "every registered source has exactly one freshness classification")
municipal = [o for o in obs if o["metricId"] == "pop_municipality"]
check(len(municipal) == len(places) and all(o["geo"] == places[o["placeId"]]["geo"]["principalCsd"]
      and o["sourceId"] == "statcan-17-10-0155-01" for o in municipal), "municipal estimates use matching census subdivisions")
for o in obs:
    if o["metricId"] != "pop_estimate" or o["value"] is None:
        continue
    p = places[o["placeId"]]
    area = p["geo"].get("cmaPart") or p["geo"].get("cma") or p["geo"]["principalCsd"]
    check(o["geo"] == area and p["population"]["value"] == o["value"] and p["population"]["sourceId"] == o["sourceId"]
          and p["population"]["period"] == o["period"] + "-07-01", f"{p['name']} headline matches area and year")
check(all("100% data" in m["basis"] and "institutional" in m["basis"] for m in metrics.values()
          if m["id"].startswith("lang_")), "census language measures use the full non-institutional population")
check(all("no fixed workplace" in m["basis"] for m in metrics.values() if m["id"].startswith("commute_")),
      "census commuting scope includes workers without a fixed workplace address")

# 4. Geography honesty: a value measured for a broader area must be flagged
for o in obs:
    p = places[o["placeId"]]
    lvl = o["geo"]["level"]
    fl = set(o.get("flags", []))
    if o["value"] is None:
        continue  # missing values are shown as missing; their geo only says what was looked up
    if lvl == "province" and "provincial_value" not in fl:
        fails.append(f"province-level value not flagged: {o['placeId']} {o['metricId']}")
    if lvl == "economic_region" and "regional_value" not in fl and o["metricId"].startswith(("lfs_", "imm_", "jvws_")):
        fails.append(f"ER-level value not flagged: {o['placeId']} {o['metricId']}")
    if p["id"] in ("ottawa", "gatineau") and lvl == "cma" and "cma_wide" not in fl and o["metricId"].startswith(("rent_", "lfs_", "imm_")):
        fails.append(f"Ottawa–Gatineau CMA-wide value not flagged: {o['placeId']} {o['metricId']}")
oks.append("geography flags checked")
# Toronto CMA values must never be attached to a separate Mississauga/Brampton place
check(not any(pid in places for pid in ("mississauga", "brampton")), "no municipality-level duplicates of Toronto CMA")


# Contract regressions on the actual generated snapshot, independent of raw caches.
programs = json.loads((D / "programs.json").read_text())
fstp = next((p for p in programs if p["id"] == "express-entry-fstp"), None)
check(bool(fstp and fstp["jobOfferRequired"] == "conditional" and "certificate" in fstp.get("jobOfferNote", "").lower()
           and " or " in fstp.get("jobOfferNote", "").lower()), "FSTP preserves job offer OR certificate alternative")
mbm = [o for o in obs if o["metricId"].startswith("cost_mbm_")]
check(bool(mbm) and all(o.get("referenceHouseholdSize") == (5 if places[o["placeId"]]["province"] == "NU" else 4)
                       and bool(o.get("methodology")) for o in mbm), "MBM observations preserve methodology and four/five-person reference household")
wage_table = json.loads((D / "wages.json").read_text())
missing_provenance = [(noc, geo) for noc, cells in wage_table["byNoc"].items() for geo, cell in cells.items()
                      if not wage_table.get("metadata", {}).get(noc, {}).get(geo, {}).get("referencePeriod")
                      or not wage_table.get("metadata", {}).get(noc, {}).get(geo, {}).get("methodology") or cell[3] not in (0, 1)]
check(bool(wage_table["byNoc"]) and not missing_provenance, f"Every wage cell retains individual period, methodology and annual/hourly unit ({len(missing_provenance)} missing)")


# Employment outlooks: shape, scale, geographies, our places' primary regions, no stored "Undetermined".
outlooks = json.loads((D / "outlooks.json").read_text())
scale = [r.get("label") for r in outlooks.get("scale", [])]
check(scale == ["Very limited", "Limited", "Moderate", "Good", "Very good"], f"Outlook scale is the five published ratings, worst to best ({scale})")
cells = [(noc, key, v) for noc, row in outlooks.get("byNoc", {}).items() for key, v in row.items()]
check(bool(cells) and all(isinstance(v, int) and not isinstance(v, bool) and 0 <= v < len(scale) for _, _, v in cells),
      "Every outlook cell is an index into the published scale (no 'Undetermined', no zero-filled gaps)")
check(all(key in outlooks.get("geos", {}) for _, key, _ in cells), "Every outlook geography is described in geos")
check("undetermined" not in json.dumps(outlooks).lower(), "No 'Undetermined' text stored in outlooks.json")
check(all(len(noc) == 5 and noc.isdigit() for noc in outlooks.get("byNoc", {})) and set(outlooks.get("byNoc", {})) <= {o["noc"] for o in json.loads((D / "occupations.json").read_text())},
      "Outlook NOC codes are NOC 2021 unit groups present in occupations.json")
check(re.fullmatch(r"20\d{2}-20\d{2}", outlooks.get("edition", "")) is not None and outlooks.get("released") is not None, f"Outlook edition and release date present ({outlooks.get('edition')}, {outlooks.get('released')})")
outlook_source = next((r for r in json.loads((D / "sources.json").read_text()) if r["id"] == outlooks.get("sourceId")), None)
check(outlook_source is not None and outlook_source.get("referencePeriod") == outlooks.get("edition"), "Outlook sourceId is a SourceRecord for the same edition")
all_keys = {key for _, key, _ in cells}
missing_er = sorted({p["geo"]["economicRegions"][0]["id"] for p in places.values()} - set(outlooks.get("geos", {})))
check(not missing_er, f"Every place's primary economic region appears in outlooks.json geos (missing: {missing_er})")
check(all(outlooks["geos"][k]["level"] in ("economic_region", "province") for k in outlooks.get("geos", {})), "Outlook geographies are economic regions or provinces")
check(bool(all_keys), "Outlook cells exist for places' regions")


# Regulated professions: shape, allowed values, honest provenance.
reg = json.loads((D / "regulation.json").read_text())
reg_sources = {r["id"]: r for r in json.loads((D / "sources.json").read_text())}
reg_occ = {o["noc"] for o in json.loads((D / "occupations.json").read_text())}
reg_status = {d["id"] for d in reg.get("statusTypes", [])}
reg_req = {d["id"] for d in reg.get("requirementTypes", [])}
reg_records = reg.get("records", [])
check(reg.get("schemaVersion") == 1 and bool(reg.get("generatedAt")) and bool(reg_records), f"regulation.json has records and a generation time ({len(reg_records)} records)")
check(reg_status == {"regulated", "not_regulated", "varies", "unknown"} and all(d.get("meaning") for d in reg["statusTypes"] + reg["requirementTypes"]), "regulation status and requirement types are documented")
check(all(r["status"] in reg_status and (r.get("requirement") is None or r["requirement"] in reg_req) for r in reg_records), "regulation statuses and requirements are among the documented values")
check(all(r["noc"] in reg_occ for r in reg_records), "every regulation record is for a NOC in occupations.json")
check(all(r["jurisdiction"] in reg["jurisdictions"] and len(reg["jurisdictions"]) == 13 for r in reg_records), "regulation jurisdictions are the 13 provinces and territories")
check(all(str(r.get("sourceUrl", "")).startswith("http") and re.fullmatch(r"\d{4}-\d{2}-\d{2}", r.get("lastChecked", "")) and r.get("sourceId") in reg_sources for r in reg_records), "every regulation record has a source URL, a registered source and a lastChecked date")
check(all((r.get("regulator") or {}).get("name") and (r["regulator"].get("url") or "").startswith("http") for r in reg_records if r["status"] == "regulated"), "every regulated record names a regulator with a link")
check(all(r.get("sourceRead") for r in reg_records if r["status"] in ("regulated", "varies")), "regulated and varies records rest on pages that were read, not pages that refused automated access")
check(len({(r["noc"], r["jurisdiction"], r.get("variant", "")) for r in reg_records}) == len(reg_records), "regulation records are unique per NOC, jurisdiction and variant")
check(all(r.get("notes") for r in reg_records if r["status"] in ("unknown", "not_regulated")), "unknown and not_regulated records explain themselves")


# Job Vacancy and Wage Survey: shape, quality handling, honest levels, region coverage, layer values.
jv = json.loads((D / "vacancies.json").read_text())
jv_sources = {r["id"]: r for r in json.loads((D / "sources.json").read_text())}
check(jv.get("sourceId") in jv_sources and jv.get("occupationSourceId") in jv_sources, "JVWS source records exist for both tables")
check(re.fullmatch(r"20\d{2}-Q[1-4]", jv.get("latest", "")) is not None and jv.get("periods", [""])[-1] == jv.get("latest") and len(jv.get("periods", [])) >= 8,
      f"JVWS history has at least 8 quarters ending at the latest ({len(jv.get('periods', []))} to {jv.get('latest')})")
check(jv.get("seasonalAdjustment") == "unadjusted" and jv.get("frequency") == "quarterly" and bool(jv.get("released")), "JVWS frequency, seasonal adjustment and release date recorded")
n_periods = len(jv.get("periods", []))
bad_region = []
for key, e in jv.get("region", {}).items():
    for stat in ("vacancies", "employees", "rate", "wage"):
        vals, q = e.get(stat, []), e.get(stat + "Q", "")
        if len(vals) != n_periods or len(q) != n_periods or any((v is None) != (c in "Fx.") for v, c in zip(vals, q)) or any(v is not None and v <= 0 for v in vals):
            bad_region.append((key, stat))
check(bool(jv.get("region")) and not bad_region, f"JVWS region series: aligned, letters match values, no zero-filled missing ({bad_region[:3]})")
check(all(0 < v < 40 for e in jv["region"].values() for v in e["rate"] if v is not None), "JVWS vacancy rates are plausible percentages")
primary_ers = {p["geo"]["economicRegions"][0]["id"] for p in places.values()}
check(primary_ers <= set(jv.get("region", {})) and primary_ers <= set(jv.get("geos", {})), f"JVWS covers every place's primary economic region (missing {sorted(primary_ers - set(jv.get('region', {})))})")
parts = [(noc, key, i, part) for noc, cells in jv.get("byNoc", {}).items() for key, pair in cells.items() for i, part in enumerate(pair) if isinstance(part, list)]
# A vacancy count can be a published 0 (Statistics Canada rounds counts to the nearest 5); an offered wage can never be 0.
check(bool(parts) and all(noc.startswith(part[0]) and 1 <= len(part[0]) <= 5 and part[1] is not None and part[1] >= (0 if i == 0 else 0.01) and part[2] in "ABCDE-" and part[3] in (0, 1) for noc, _, i, part in parts),
      "JVWS occupation values are published values of the unit group or a parent group, with a quality letter; no null, no zero wage")
check(all(key in jv["geos"] for cells in jv["byNoc"].values() for key in cells), "JVWS occupation cells point at described geographies")
check(all(c in jv["classes"] for _, _, _, p in parts for c in [p[0]] if len(c) < 5), "JVWS parent groups used have a title")
unit_group_share = sum(1 for _, _, _, part in parts if len(part[0]) == 5) / max(1, len(parts))
check(0.2 < unit_group_share < 1, f"JVWS occupation levels are mixed (unit-group share {unit_group_share:.0%}), not all forced to one level")
check(set(jv["byNoc"]) <= {o["noc"] for o in json.loads((D / "occupations.json").read_text())}, "JVWS NOC codes are NOC 2021 unit groups in occupations.json")
for metric in ("jvws_vacancy_rate", "jvws_offered_wage"):
    m = metrics.get(metric)
    rows = [o for o in obs if o["metricId"] == metric]
    check(m is not None and m.get("mapLayer") and m["category"] == "work" and m["geoLevel"] == "economic_region" and len(rows) == len(places),
          f"{metric}: map layer in Work, one observation per place ({len(rows)})")
    check(all(o["period"] == jv["latest"] and "regional_value" in o.get("flags", []) and o["geo"]["level"] == "economic_region" and o["sourceId"] == jv["sourceId"] for o in rows),
          f"{metric}: latest quarter, economic-region geography, flagged regional_value")
    check(all((o["value"] is None) == bool(set(o.get("flags", [])) & {"suppressed", "not_available", "too_unreliable"}) for o in rows), f"{metric}: missing values carry a reason, present values none")
toronto_rate = next(o for o in obs if o["placeId"] == "toronto" and o["metricId"] == "jvws_vacancy_rate")
check(toronto_rate["value"] == jv["region"]["3530"]["rate"][-1], "Toronto vacancy-rate observation equals the last point of the region series")


def value(pid: str, mid: str):
    for o in obs:
        if o["placeId"] == pid and o["metricId"] == mid:
            return o
    return None


if VERIFY_SOURCES:
    # 5. Re-read a sample of displayed values from the original downloads
    RAW = Path(os.environ.get("NORTHWARD_RAW", ROOT / "data" / "raw"))


    def statcan_row(pid8: str, pred) -> list[dict]:
        import csv
        import io
        z = next((RAW / "www150.statcan.gc.ca").glob(f"*_{pid8}-eng.zip"), None)
        if z is None:
            fails.append(f"Source verification unavailable: missing raw archive {pid8}-eng.zip")
            return []
        with zipfile.ZipFile(z) as zf, zf.open(f"{pid8}.csv") as fh:
            rd = csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig"))
            return [r for r in rd if pred(r)]


    o = value("toronto", "rent_asking_1br")
    check(o is not None, "source verification target exists: Toronto asking rent")
    if o:
        y, q = o["period"].split("-Q")  # StatCan quarterly REF_DATE is the quarter's first month
        ref = f"{y}-{(int(q) - 1) * 3 + 1:02d}"
        rows = statcan_row("46100092", lambda r: r["REF_DATE"] == ref and r["DGUID"] == "2021S0503535"
                           and r["Rental unit type"] == "Apartment - 1 bedroom" and r["Estimates"] == "Average asking rent")
        raw = [float(r["VALUE"]) for r in rows if r["VALUE"]]
        check(bool(raw) and abs(raw[0] - o["value"]) < 0.5, f"Toronto 1-bed asking rent {o['period']}: app {o['value']} vs StatCan {raw[:1]}")

    o = value("kelowna", "lfs_unemployment_rate")
    check(o is not None, "source verification target exists: Kelowna unemployment")
    if o:
        rows = statcan_row("14100459", lambda r: r["REF_DATE"] == o["period"] and r["GEO"].startswith("Kelowna")
                           and r.get("Labour force characteristics") == "Unemployment rate"
                           and "Seasonally adjusted" in json.dumps(r) and "Estimate" in json.dumps(r))
        raw = [float(r["VALUE"]) for r in rows if r["VALUE"]]
        check(bool(raw) and abs(raw[0] - o["value"]) < 0.05, f"Kelowna unemployment {o['period']}: app {o['value']} vs StatCan {raw[:1]}")

    jv_rows = statcan_row("14100441", lambda r: r["REF_DATE"] == "2026-04" and r["DGUID"] == "2021S05005920" and r["Statistics"] == "Job vacancy rate")
    jv_obs = value("vancouver", "jvws_vacancy_rate")
    check(bool(jv_rows) and jv_obs is not None and jv_obs["period"] == "2026-Q2" and abs(float(jv_rows[0]["VALUE"]) - jv_obs["value"]) < 0.05,
          f"Vancouver JVWS vacancy rate: app {jv_obs and jv_obs['value']} vs StatCan {[r['VALUE'] for r in jv_rows[:1]]}")
    # Concrete occupation cells, each re-read from the raw table; a missing raw row or app cell fails (never silently skipped).
    def raw_occ(dguid: str, noc: str, stat: str):
        rows = statcan_row("14100444", lambda r: r["REF_DATE"] == "2026-04" and r["DGUID"] == dguid and r["National Occupational Classification"].endswith(f"[{noc}]") and r["Statistics"] == stat)
        return rows[0]["VALUE"] if rows else None

    toronto = jv["byNoc"].get("64100", {}).get("3530")
    raw = raw_occ("2021S05003530", "64100", "Job vacancies")
    check(raw is not None and bool(toronto) and isinstance(toronto[0], list) and toronto[0][:1] == ["64100"] and toronto[0][3] == 0 and float(raw) == toronto[0][1] == 2395,
          f"JVWS retail salespersons (64100), Toronto ER unit-group vacancies: app {toronto and toronto[0]} vs StatCan {raw}")
    van = jv["byNoc"].get("42202", {}).get("5920")
    raw_er, raw_bc = raw_occ("2021S05005920", "42202", "Job vacancies"), raw_occ("2021A000259", "42202", "Job vacancies")
    check(raw_er == "" and raw_bc == "790" and bool(van) and isinstance(van[0], list) and van[0][0] == "42202" and van[0][3] == 1 and van[0][1] == 790
          and jv["geos"].get("BC", {}).get("level") == "province",
          f"JVWS early childhood educators (42202), Vancouver: ER count withheld (raw {raw_er!r}), falls back to the British Columbia unit group = {raw_bc} (app {van and van[0]})")

    wages = json.loads((D / "wages.json").read_text())
    er = places["calgary"]["geo"]["economicRegions"][0]["id"]
    cell = wages["byNoc"].get("31301", {}).get(er)
    check(cell is not None, "source verification target exists: Calgary RN median wage")
    # Select the exact edition cited by this snapshot, never an arbitrary cached CSV.
    from common.fetch import _cache_path
    source = next((r for r in json.loads((D / "sources.json").read_text()) if r["id"] == wages["sourceId"]), {})
    jb = _cache_path(source["downloadUrl"], None, None) if source.get("downloadUrl") else None
    if jb is not None and not jb.exists():
        jb = None
    if cell and jb:
        import csv
        with open(jb, encoding="utf-8-sig", errors="replace") as fh:
            rows = [r for r in csv.DictReader(fh) if r.get("NOC_CNP") == "NOC_31301" and r.get("ER_Code_Code_RE") in (er, "ER" + er)]
        raw_med = [r.get("Median_Wage_Salaire_Median") for r in rows]
        check(bool(rows) and abs(float(raw_med[0]) - cell[1]) < 0.01, f"Job Bank RN median, ER {er}: app {cell[1]} vs CSV {raw_med[:1]}")
        provenance = wages.get("metadata", {}).get("31301", {}).get(er, {})
        check(bool(rows) and provenance.get("referencePeriod") == rows[0]["Reference_Period"] and provenance.get("methodology") == rows[0]["Data_Source_E"], "Job Bank RN period and methodology match its raw source record")
    elif cell:
        fails.append(f"Source verification unavailable: missing Job Bank wage CSV for ER {er}")

else:
    print("SKIP source integration checks (run --sources with the original raw downloads)")

o = value("toronto", "pop_2021")
check(o is not None and o["value"] == 6202225, f"Toronto CMA 2021 population = 6,202,225 ({o and o['value']})")

for m in oks:
    print("ok  ", m)
for m in fails[:40]:
    print("FAIL", m)
print(f"{len(oks)} ok, {len(fails)} failed")
sys.exit(1 if fails else 0)
