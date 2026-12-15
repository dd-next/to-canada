"""Statistics Canada Job Vacancy and Wage Survey (JVWS) -> vacancies.json, observations, series, metrics.

Tables (both quarterly, NOT seasonally adjusted, NOC 2021, economic regions 2021 plus provinces):
  * 14-10-0441-01  job vacancies, payroll employees, job vacancy rate, average offered hourly wage, all occupations, by economic region.
  * 14-10-0444-01  job vacancies and average offered hourly wage by occupation (NOC 2021 unit group and every parent level), by economic region.

JVWS measures what employers advertise for vacant positions ("offered" wages), which is a different thing from the Job Bank wages of
people employed in an occupation. The tables publish an average offered wage only; no median is published, so none is shown.
The occupation table has no payroll employees, so no occupation-level vacancy rate exists; we never compute one.

StatCan quality letters (A excellent .. E use with caution, F too unreliable to publish) are kept; F, suppressed ("x") and
not-available ("..") cells become null, never 0.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common.contract import geo, load_places, obs, PROCESSED  # noqa: E402
from common.statcan import read_table, source_record, cube_metadata, table_zip  # noqa: E402
from wages import PRUID, municipal_ers  # noqa: E402

T_ER, T_OCC = "14-10-0441-01", "14-10-0444-01"
SRC_ER, SRC_OCC = f"statcan-{T_ER}", f"statcan-{T_OCC}"
#: Quarters of region history kept for the charts (4 years).
HISTORY_QUARTERS = 16
NOC_COL = "National Occupational Classification"

#: NOC 2021 hierarchy by code length, as StatCan labels it.
LEVELS = {5: "unit group", 4: "minor group", 3: "sub-major group", 2: "major group", 1: "broad occupational category"}
STATS = {"Job vacancies": "vacancies", "Payroll employees": "employees", "Job vacancy rate": "rate", "Average offered hourly wage": "wage"}
QUALITY_WORDS = {"A": "excellent", "B": "very good", "C": "good", "D": "acceptable", "E": "use with caution"}
#: Statuses that mean there is no usable number. F = too unreliable to publish, x = suppressed, .. = not available.
NO_VALUE = {"F", "x", "X", "..", "...", ""}

METRIC_RATE, METRIC_WAGE, METRIC_VAC = "jvws_vacancy_rate", "jvws_offered_wage", "jvws_job_vacancies"


# ---------------------------------------------------------------------------------------------------- parsing
def quarter_label(ref_date: str) -> str:
    """StatCan quarterly REF_DATE is the quarter's first month: '2026-04' -> '2026-Q2'."""
    m = re.fullmatch(r"(\d{4})-(01|04|07|10)", ref_date or "")
    if not m:
        raise ValueError(f"Unexpected JVWS reference date {ref_date!r}: manual review required")
    return f"{m.group(1)}-Q{(int(m.group(2)) - 1) // 3 + 1}"


def parse_cell(value, status) -> tuple[float | None, str]:
    """(number, status) -> (value or None, code). Code is the quality letter A-E for a number, else 'F' / 'x' / '..'.

    A number carrying quality F is withheld, and a missing number is never turned into 0.
    """
    code = (status or "").strip()
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None, code if code in NO_VALUE - {""} else ".."
    if code in NO_VALUE - {""}:
        return None, code
    return float(value), code or "-"  # "-" = StatCan gave no quality letter; never assumed to be A


def quality_char(code: str) -> str:
    """One character per quarter: quality letter A-E, 'F' too unreliable, 'x' suppressed, '.' not available."""
    return code if len(code) == 1 else "."


def class_of(label: str) -> tuple[str, str] | None:
    """'Early childhood educators and assistants [42202]' -> ('42202', title). Totals/unclassified have no code -> None."""
    m = re.fullmatch(r"(.*?)\s*\[(\d{1,5})\]", (label or "").strip())
    return (m.group(2), m.group(1)) if m else None


def level_name(code: str) -> str:
    return LEVELS[len(code)]


def flags_for(code: str) -> list[str]:
    return {"E": ["use_with_caution"], "F": ["too_unreliable"], "x": ["suppressed"], "X": ["suppressed"], "..": ["not_available"], "...": ["not_available"]}.get(code, [])


def dguid_of(key: str) -> str:
    """ER code ('3530') -> '2021S05003530'; province abbreviation ('BC') -> '2021A000259'."""
    return f"2021S0500{key}" if key.isdigit() else f"2021A0002{PRUID[key]}"


# ---------------------------------------------------------------------------------------------------- region
def region_keys(places: list[dict]) -> dict[str, dict]:
    """{er_code: {name, province}} for every place's primary economic region."""
    out = {}
    for p in places:
        er = p["geo"]["economicRegions"][0]
        out[str(er["id"])] = {"name": er["name"], "province": p["province"]}
    # Additional profile areas need the lookup table, without adding any
    # synthetic municipal observations to the generated metro series.
    # The survey reports seven pooled areas without a single-region DGUID.
    # Keep these out of all single-region lookups. New omissions must stop the import.
    pooled = {"1040", "2480", "2490", "4640", "4670", "4680", "4750", "4760",
              "4840", "4870", "5960", "5970"}
    for code, (name, province) in municipal_ers().items():
        if code not in pooled:
            out.setdefault(code, {"name": name, "province": province})
    return out


def build_region(df: pd.DataFrame, keys: dict[str, dict]):
    """Rows of table 14-10-0441-01 -> (quarter labels, REF_DATEs, series per geography key, geos). Raises when a geography is absent."""
    periods_all = sorted(df.REF_DATE.unique())
    periods = periods_all[-HISTORY_QUARTERS:]
    wanted = {er: er for er in keys} | {prov: prov for prov in {v["province"] for v in keys.values()}}
    region, geos = {}, {}
    for key in wanted:
        sub = df[(df.DGUID == dguid_of(key)) & df.REF_DATE.isin(periods)]
        if sub.empty:
            raise ValueError(f"JVWS table has no rows for geography {key} ({dguid_of(key)}); the publisher changed its regions, manual review required")
        entry = {}
        by = {(r.REF_DATE, STATS[r.Statistics]): parse_cell(r.VALUE_NUM, r.STATUS) for r in sub.itertuples() if r.Statistics in STATS}
        for stat in STATS.values():
            cells = [by.get((p, stat), (None, "..")) for p in periods]
            entry[stat] = [v for v, _ in cells]
            entry[stat + "Q"] = "".join(quality_char(c) for _, c in cells)
        region[key] = entry
        first = sub.iloc[0]
        # One canonical English name per region: the place list's (en dash), not StatCan's "Halifax, Nova Scotia" or Job Bank's short form.
        name = keys[key]["name"].split(" / ")[0].replace("--", "\u2013").strip() if key.isdigit() else first.GEO
        geos[key] = geo("economic_region" if key.isdigit() else "province", key if key.isdigit() else PRUID[key], name, first.DGUID,
                        "ER 2021" if key.isdigit() else None)
    return [quarter_label(p) for p in periods], periods, region, geos


# ---------------------------------------------------------------------------------------------------- occupations
def cells_by_geo(df: pd.DataFrame, period: str) -> tuple[dict, dict]:
    """Latest-period rows of table 14-10-0444-01 -> ({(dguid, code): {'vac': (v, q), 'wage': (v, q)}}, {code: title})."""
    cells: dict = {}
    titles: dict = {}
    sub = df[df.REF_DATE == period]
    for r in sub.itertuples():
        cls = class_of(getattr(r, "NOC"))
        if not cls or r.Statistics not in ("Job vacancies", "Average offered hourly wage"):
            continue
        code, title = cls
        titles[code] = title
        cells.setdefault((r.DGUID, code), {})["vac" if r.Statistics == "Job vacancies" else "wage"] = parse_cell(r.VALUE_NUM, r.STATUS)
    return cells, titles


def resolve_measure(noc: str, er_key: str, prov_key: str | None, cells: dict, measure: str):
    """Most detailed JVWS cell with a published `measure` ('vac' or 'wage') for `noc` near this region.

    Detail comes first: unit group, then minor group, sub-major group, major group, broad category; at each level the economic
    region wins over the province. Returns [code, value, quality, scope] (scope 0 = economic region, 1 = province) or None.
    """
    for n in range(5, 0, -1):
        code = noc[:n]
        for scope, key in ((0, er_key), (1, prov_key)):
            if key is None:
                continue
            value, quality = (cells.get((dguid_of(key), code)) or {}).get(measure, (None, ".."))
            if value is not None:
                return [code, value, quality, scope]
    return None


def missing_status(noc: str, er_key: str, cells: dict, measure: str) -> str | None:
    """Why a measure is missing: StatCan's status of the occupation's own unit-group cell in the region ('F' too unreliable, 'x' suppressed), else None."""
    code = ((cells.get((dguid_of(er_key), noc)) or {}).get(measure) or (None, ".."))[1]
    return ("x" if code in ("x", "X") else code) if code in ("F", "x", "X") else None


def resolve_cell(noc: str, er_key: str, prov_key: str | None, cells: dict):
    """[vacancies part, wage part] for an occupation; each part is resolved on its own because StatCan often publishes the offered
    wage for a unit group whose vacancy count is too unreliable (and the other way round). A part nobody published is the unit
    group's status code ('F' or 'x', kept so the page can say why) or null. None when neither measure exists anywhere and no status is known."""
    parts = []
    for measure in ("vac", "wage"):
        parts.append(resolve_measure(noc, er_key, prov_key, cells, measure) or missing_status(noc, er_key, cells, measure))
    return None if all(p is None for p in parts) else parts


def build_occupations(cells: dict, titles: dict, keys: dict[str, dict], nocs: list[str], whole_province: set[str]):
    """{noc: {er_key: [part | 'F' | 'x' | None, part | 'F' | 'x' | None]}} for each place region, plus stats and class titles."""
    by_noc: dict[str, dict] = {}
    used_titles: dict[str, str] = {}
    stats = {"combos": 0, "none": 0, "vac": {}, "wage": {}, "vacProvince": 0, "wageProvince": 0, "perRegion": {}}
    for er, info in keys.items():
        prov = None if er in whole_province else info["province"]
        reg = stats["perRegion"].setdefault(er, {"vacUnitGroup": 0, "wageUnitGroup": 0, "none": 0})
        for noc in nocs:
            stats["combos"] += 1
            hit = resolve_cell(noc, er, prov, cells)
            if hit is None:
                stats["none"] += 1
                reg["none"] += 1
                continue
            by_noc.setdefault(noc, {})[er] = hit
            for name, part in zip(("vac", "wage"), hit):
                if not isinstance(part, list):
                    continue
                stats[name][level_name(part[0])] = stats[name].get(level_name(part[0]), 0) + 1
                stats[name + "Province"] += part[3]
                reg[name + "UnitGroup"] += len(part[0]) == 5
                if len(part[0]) < 5 and part[0] in titles:
                    used_titles[part[0]] = titles[part[0]]
    return dict(sorted(by_noc.items())), dict(sorted(used_titles.items())), stats


# ---------------------------------------------------------------------------------------------------- output
def metrics() -> list[dict]:
    base = dict(category="work", geoLevel="economic_region", periodType="quarter", seasonalAdjustment="unadjusted", sourceIds=[SRC_ER])
    note = ("Statistics Canada Job Vacancy and Wage Survey (Table 14-10-0441-01), quarterly, unadjusted. "
            "Compare the same quarter across regions or years. Several places can share one economic region. "
            "Pooled areas without an individual region DGUID are excluded. Statistics Canada quality letters "
            "A to E are retained. F means too unreliable to publish.")
    return [
        {**base, "id": METRIC_RATE, "label": "Job vacancy rate (JVWS, economic region, all occupations)", "shortLabel": "Job vacancy rate",
         "unit": "percent", "decimals": 1, "higherIs": "neutral", "mapLayer": True,
         "description": "Vacant positions as a percentage of all positions (vacancies plus payroll employees) in the economic region, all occupations. A job is vacant when the employer is actively recruiting from outside the organization. A higher rate means employers report more unfilled positions relative to jobs.",
         "basis": "vacancies / (vacancies + payroll employees), economic region, all occupations, quarterly, not seasonally adjusted",
         "comparabilityNote": note},
        {**base, "id": METRIC_WAGE, "label": "Average offered hourly wage (JVWS, economic region, all occupations)", "shortLabel": "Average offered wage",
         "unit": "CAD_hour", "decimals": 2, "higherIs": "neutral", "mapLayer": True,
         "description": "Average hourly wage employers offer for vacant positions in the economic region, all occupations. This is advertised pay for open jobs, not what people employed today earn; it also depends on the mix of occupations employers are hiring for.",
         "basis": "average offered wage for job vacancies, gross hourly, economic region, all occupations, quarterly, not seasonally adjusted",
         "comparabilityNote": note + " The average reflects each region's mix of vacant jobs, so a higher figure can come from hiring in higher-paid occupations rather than higher pay for the same job."},
        {**base, "id": METRIC_VAC, "label": "Job vacancies (JVWS, economic region, all occupations)", "shortLabel": "Job vacancies",
         "unit": "count", "decimals": 0, "higherIs": "neutral", "mapLayer": False,
         "description": "Number of vacant positions in the economic region, all occupations (Statistics Canada rounds the published count).",
         "basis": "count of vacant positions, economic region, all occupations, quarterly, not seasonally adjusted",
         "comparabilityNote": note + " Counts scale with region size; use the rate to compare regions."},
    ]


def observation_note(region_name: str, stat_q: str, period: str, place_name: str, er_is_whole_province: bool) -> str:
    q = quality_text(stat_q)
    where = f"{region_name}" + (" (the whole province or territory is one economic region)" if er_is_whole_province else " economic region")
    return f"{where}, quarter {period} (not seasonally adjusted). Statistics Canada does not publish JVWS estimates for {place_name} itself.{q}"


def quality_text(letter: str) -> str:
    return f" Statistics Canada quality indicator {letter} ({QUALITY_WORDS[letter]})." if letter in QUALITY_WORDS else ""


def build_observations(places: list[dict], region: dict, geos: dict, periods: list[str], whole_province: set[str]):
    latest = periods[-1]
    observations, series = [], []
    for p in places:
        er = p["geo"]["economicRegions"][0]
        key = str(er["id"])
        entry, gref = region[key], geos[key]
        flags_extra = ["regional_value"]
        for stat, metric, unit, label in (("rate", METRIC_RATE, "percent", "Job vacancy rate"), ("wage", METRIC_WAGE, "CAD_hour", "Average offered hourly wage"),
                                          ("vacancies", METRIC_VAC, "count", "Job vacancies")):
            v, q = entry[stat][-1], entry[stat + "Q"][-1]
            fl = flags_extra + flags_for(".." if q == "." else q)
            note = observation_note(gref["name"], q, latest, p["name"], key in whole_province)
            observations.append(obs(p["id"], metric, v, latest, gref, SRC_ER, fl, note))
            if stat in ("rate", "wage"):
                pts = []
                for t, val, qq in zip(periods, entry[stat], entry[stat + "Q"]):
                    pt: dict = {"t": t, "v": val}
                    if val is None:
                        pt["f"] = flags_for(".." if qq == "." else qq) or ["not_available"]
                    elif qq == "E":
                        pt["f"] = ["use_with_caution"]
                    pts.append(pt)
                series.append({"id": f"{metric}:{p['id']}", "label": f"{label}, {gref['name']}", "unit": unit, "placeId": p["id"], "metricId": metric,
                               "geo": gref, "sourceId": SRC_ER, "seasonalAdjustment": "unadjusted", "points": pts})
    return observations, series


def occupation_history(df: pd.DataFrame, nocs: list[str]) -> dict:
    """Five unadjusted quarters at fixed NOC and geography, with no parent fallbacks."""
    geos = {dguid_of(code): code for code in PRUID}
    geos["2021A000011124"] = "CA"
    rows = df.loc[(df.Statistics == "Job vacancies") & df.DGUID.isin(geos)]
    dates = sorted(rows.REF_DATE.unique())[-5:]
    if len(dates) != 5 or dates[-1] != max(df.REF_DATE):
        raise ValueError("JVWS occupation history requires five complete quarters")
    periods = [quarter_label(d) for d in dates]
    if any(pd.Period(b, freq="Q") - 1 != pd.Period(a, freq="Q") for a, b in zip(periods, periods[1:])):
        raise ValueError("Non-consecutive JVWS occupation quarters")
    points = {}
    wanted = set(nocs)
    for row in rows[rows.REF_DATE.isin(dates)].itertuples():
        parsed = class_of(row.NOC)
        if not parsed or parsed[0] not in wanted:
            continue
        key = (parsed[0], geos[row.DGUID], row.REF_DATE)
        value, status = parse_cell(row.VALUE_NUM, row.STATUS)
        if key in points or row.SCALAR_FACTOR != "units" or row.UOM != "Number":
            raise ValueError(f"Duplicate or unexpected JVWS occupation unit for {key}")
        if value is not None and (value < 0 or value % 5 != 0 or status not in QUALITY_WORDS):
            raise ValueError(f"Unexpected published JVWS vacancy count or quality for {key}")
        points[key] = (None if value is None else int(value), quality_char(status).replace("X", "x"))
    result = {}
    for noc in sorted(wanted):
        series = {}
        for geo_key in geos.values():
            cells = [points.get((noc, geo_key, d), (None, ".")) for d in dates]
            series[geo_key] = [[v for v, _ in cells], "".join(q for _, q in cells)]
        result[noc] = series
    for code in geos.values():
        if not any((noc, code, dates[-1]) in points for noc in wanted):
            raise ValueError(f"JVWS occupation geography missing for {code}")
    return {"periods": periods, "byNoc": result}


def build(places=None, nocs: list[str] | None = None):
    places = places or load_places()
    if nocs is None:
        nocs = [o["noc"] for o in json.loads((PROCESSED / "work" / "occupations.json").read_text(encoding="utf-8"))]
    keys = region_keys(places)
    df_er = read_table(T_ER)
    if set(df_er.SCALAR_FACTOR) != {"units"}:
        raise ValueError(f"JVWS scalar factor is {sorted(set(df_er.SCALAR_FACTOR))}, expected units only; manual review required")
    needed = {dguid_of(k) for k in keys} | {dguid_of(v["province"]) for v in keys.values()}
    period_labels, raw_periods, region, geos = build_region(df_er, keys)
    # ERs equal to their whole province or territory (PE, Yukon, NWT, Nunavut): a province lookup would be the same cell.
    whole_province = {k for k, v in keys.items() if geos[k]["name"].split(",")[0].strip() == geos[v["province"]]["name"]}
    needed.add("2021A000011124")
    cutoff = raw_periods[-6]
    df_occ = read_table(T_OCC, usecols=["REF_DATE", "DGUID", NOC_COL, "Statistics", "SCALAR_FACTOR", "UOM", "VALUE", "STATUS"], row_filter=lambda c: c[c.DGUID.isin(needed) & (c.REF_DATE >= cutoff)])
    df_occ = df_occ.rename(columns={NOC_COL: "NOC"})
    occ_period = max(df_occ.REF_DATE)
    cells, titles = cells_by_geo(df_occ, occ_period)
    by_noc, classes, stats = build_occupations(cells, titles, keys, nocs, whole_province)
    observations, series = build_observations(places, region, geos, period_labels, whole_province)
    meta = release_meta()
    table = {
        "sourceId": SRC_ER,
        "occupationSourceId": SRC_OCC,
        "frequency": "quarterly",
        "seasonalAdjustment": "unadjusted",
        "latest": period_labels[-1],
        "occupationPeriod": quarter_label(occ_period),
        "occupationHistory": occupation_history(df_occ, nocs),
        "released": meta,
        "periods": period_labels,
        "geos": dict(sorted(geos.items())),
        "region": dict(sorted(region.items())),
        "classes": classes,
        "byNoc": by_noc,
    }
    return table, observations, series, stats


def release_meta() -> str | None:
    """Release date of the region table: WDS cube metadata, else the Last-Modified / retrieval date of the downloaded zip."""
    try:
        released = (cube_metadata(T_ER).get("releaseTime") or "")[:10]
        if released:
            return released
    except Exception:  # noqa: BLE001 - WDS metadata is best effort (503s happen); the download itself is intact
        pass
    from email.utils import parsedate_to_datetime
    _, fm = table_zip(T_ER)
    try:
        return parsedate_to_datetime(fm["lastModified"]).date().isoformat()
    except (KeyError, TypeError, ValueError):
        return (fm.get("retrievedAt") or "")[:10] or None


def write(table: dict) -> Path:
    out = PROCESSED / "work" / "vacancies.json"
    out.write_text(json.dumps(table, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    return out


def sources(table: dict, stats: dict) -> list[dict]:
    def levels(name: str) -> str:
        return ", ".join(f"{k} {v:,}" for k, v in sorted(stats[name].items(), key=lambda kv: -kv[1]))
    first, last = table["periods"][0], table["periods"][-1]
    common = [
        "Quarterly, not seasonally adjusted (the survey publishes seasonally adjusted regional series separately; we use the unadjusted table because it is the one with offered wages). Reference quarter label: Q2 = April to June (StatCan REF_DATE 2026-04).",
        "A job is vacant if it is vacant on the reference date (or will become vacant during the month), has tasks to be carried out, and the employer is actively seeking a worker outside the organization.",
        "Quality indicators A (excellent) to E (use with caution) are kept; F (too unreliable to publish), suppressed (x) and not available (..) cells are stored as missing, never 0.",
        "Offered wage: the average hourly wage employers offer for vacant positions, excluding overtime, tips, commissions and bonuses. Where an employer advertises a range, or wages differ among vacancies for the same occupation, the lowest value is reported, so the average sits toward the low end of advertised pay. It can differ from the wage actually paid once the job is filled.",
        "Data for the second and third quarters of 2020 are unavailable (pandemic suspension); not part of the window shown here.",
        "Statistics Canada pools some small economic regions for reliability. Seven pooled areas have no individual economic region DGUID and are excluded.",
    ]
    return [
        source_record(T_ER, reference_period=f"{first} to {last} (quarterly)",
                      transformations=[f"Selected individual economic regions with matching 2021 DGUIDs and their provinces. Excluded seven pooled geographies. Kept {len(table['periods'])} quarters ({first} to {last}) of job vacancies, payroll employees, job vacancy rate and average offered hourly wage with their quality indicators.",
                                       "Placed each value on the place whose primary economic region it describes (flag regional_value); the survey does not publish cities."],
                      notes=common + ["The job vacancy rate is Statistics Canada's own: vacancies / (vacancies + payroll employees)."]),
        source_record(T_OCC, reference_period=f"{table['occupationPeriod']} (latest quarter used)",
                      transformations=["Retained five quarters of exact NOC unit-group vacancy counts for Canada and each province or territory. No geography or occupation substitutions in this history.",
                                       "Kept the latest quarter for each matched individual economic region and its province, for every NOC 2021 level (unit group up to broad occupational category).",
                                       "For each NOC 2021 unit group in occupations.json chose the most detailed level with a published value: the unit group itself, else its parent minor group, sub-major group, major group or broad category; at each level the economic region is used before the province. The level and geography used are stored with every value and shown in the app.",
                                       "The vacancy count and the offered wage are each resolved on their own, because Statistics Canada often publishes the offered wage for a unit group whose vacancy count is too unreliable (and the other way round)."],
                      notes=common + [
                          f"Occupation-by-region combinations: {stats['combos']:,}. Vacancy count levels used: {levels('vac')}. Offered wage levels used: {levels('wage')}. Neither published at any level for {stats['none']:,} combinations (shown as missing).",
                          f"{stats['vacProvince']:,} vacancy counts and {stats['wageProvince']:,} offered wages are province-wide because the economic region has no published value at that level.",
                          "Published vacancy counts are multiples of 5 (rounded); a published 0 is an estimate that rounds to zero and is kept as published with its quality letter, not treated as missing.",
                          "Only an average offered wage is published; there is no median offered wage and no occupation-level job vacancy rate or payroll count, so none is shown.",
                          "Occupations are coded from employers' write-in job titles; incomplete descriptions can affect accuracy at the most detailed levels (Statistics Canada footnote).",
                      ]),
    ]


if __name__ == "__main__":
    table, observations, series, stats = build()
    print(write(table).stat().st_size, table["latest"], table["occupationPeriod"], len(observations), len(series), stats["vac"], stats["wage"], stats["none"])
