# Work domain: employment and earnings

Rebuild everything (from the raw cache in `data/raw/`; `NORTHWARD_REFRESH=1` re-downloads):

    python3 -I pipeline/work/run.py

Outputs in `data/processed/work/`: `sources`, `metrics`, `observations`, `series`, `insights`, `occupations`, `wages` (compact JSON with per-cell metadata), `outlooks` (~144 KB), `vacancies` (~0.8 MB), `job_search`.

## Sources

Use `data/processed/work/sources.json` for release and retrieval dates after each refresh.

| id | what | period / release |
|---|---|---|
| `jobbank-wages-<edition>` | ESDC Job Bank Wages (open.canada.ca dataset adad580f-76b0-4502-bd05-20c125de9116), OGL-Canada | `wages.py` discovers the latest English CSV. Each wage cell has its own reference period and method in `wages.json`. |
| `jobbank-outlooks-2025-2027` | ESDC 3-Year Employment Outlooks (dataset b0e112e9-cf53-4e79-8838-23cd98debe5b), newest English NOC 2021 XLSX (`outlooks.py` discovers it from the CKAN catalog), OGL-Canada | period 2025-2027; rows released 2025-11-17 to 2025-12-08 |
| `statcan-14-10-0441-01` | JVWS: job vacancies, payroll employees, job vacancy rate, average offered hourly wage by **economic region**, all occupations, quarterly, **unadjusted** | 2015-Q1 to 2026-Q2 (we keep 16 quarters from 2022-Q3), released 2026-09-15 |
| `statcan-14-10-0444-01` | JVWS: job vacancies and average offered hourly wage by **NOC 2021 occupation (unit group and every parent level)**, economic region and province, quarterly, unadjusted | latest quarter 2026-Q2 used, released 2026-09-15 |
| `statcan-noc-2021-v1.0` | NOC 2021 V1.0 classification structure and elements (titles, TEER = 2nd digit, broad category, 6 illustrative examples) | n/a |
| `statcan-14-10-0459-01` | LFS by CMA, **three-month moving average, seasonally adjusted** | monthly |
| `statcan-14-10-0292-01` | LFS by territory, 3MMA, SA series, total gender, 15+ | monthly |
| `statcan-14-10-0462-01` | LFS by economic region, 3MMA, **unadjusted** (used only for Brandon = Southwest MB) | monthly |

14-10-0380-01 (the older CMA table) is inactive (ends 2024-12) and was not used. 14-10-0460-01 (Montréal/Toronto/Vancouver, monthly not averaged) was not used so that all places are on the same 3MMA basis.

## Method notes

* LFS metrics: `lfs_unemployment_rate`, `lfs_employment_rate`, `lfs_participation_rate` and `lfs_unemployment_rate_change_1y` (percentage points, calculated, SE of the change in the note). All four are map layers. Period `2026-09` means the three months July to September 2026. Monthly series since 2019-01 for unemployment and employment rates (62 series).
* St. John's uses CMA code `001`. The LFS table omits leading zeros in `2021S05031`. We retain that published DGUID and verify the padded code against the place record.
* Ottawa / Gatineau: LFS Ontario part / Quebec part of CMA 505 (geo level `cma_part`, not `cma_wide`).
* Charlottetown: Prince Edward Island (province-wide, same table, flagged `provincial_value`). Whitehorse, Yellowknife, Iqaluit: territory-wide, flagged `provincial_value`. Brandon: Southwest economic region, **unadjusted** 3MMA, flagged `regional_value` (series carries `seasonalAdjustment: unadjusted`); not strictly comparable with SA values.
* Wages: kept NOC 2021 unit groups, the places' economic regions (primary + overlapping), provinces and Canada. Cells with no published value are omitted (never zero-filled, never back-filled with provincial values); the UI falls back to the province and must flag `provincial_value`. `[low, median, high, isAnnual]` as published; Job Bank states some occupations (e.g. physicians, self-employed groups) at annual rate.
* Job Bank ER names differ from the place list for ER 5920 ("Lower Mainland" vs "Lower Mainland--Southwest") and ER 6010 ("Yukon Territory" vs "Yukon"); codes match everywhere.

## Historical spot checks (2025 wage edition and September 2026 LFS)

1. Job Bank CSV row `NOC_31301, ER4830 Calgary`: 34.57 / 48.01 / 55 -> `wages.json byNoc["31301"]["4830"] = [34.57, 48.01, 55.0, 0]`.
2. 14-10-0459-01, Toronto, 2026-09, Unemployment rate, SA estimate 6.9; 2025-09 was 8.8 -> observation 6.9, change -1.9 pp.
3. 14-10-0292-01, Nunavut, 2026-09, unemployment rate, SA, total gender 15+: 11.0 -> Iqaluit observation 11.0 (`provincial_value`).
4. NOC structure row 21232 "Software developers and programmers" -> occupation TEER 1, broad category 2 (Natural and applied sciences).
5. Insight `wage-rn-regional`: RN median Calgary ER 48.01 (checked as 1).

## Job search

`job_search.json` has URL templates for Job Bank verified on 2026-11-04 (see `feedStatus` and notes). Job Bank ignores a plain `locationstring`; the location is applied only when `locationparam` holds Job Bank's own city id, so `placeLocations` maps every place to its id (looked up once from Job Bank's public location type-ahead). No postings are fetched or stored.

## Limitations

* Wages are for employed workers, by economic region, in nominal hourly or annual dollars depending on the published unit. The reference period can differ even within one occupation.
* LFS values for small CMAs have large sampling error; 3MMA smoothing overlaps consecutive months. Territory and PEI values are not city values. Nunavut SA equals unadjusted in all months since 2019.
* Job Bank's terms of use for job seekers prohibit automated query programs; there is no permitted feed of current postings, so the app links out. The monthly postings open-data CSV (dataset ea639e28-c0fc-48bf-b5dd-b8899bd43072) is historical only and was not ingested in this version.

## Employment outlooks

`outlooks.py` reads the XLSX (columns NOC_Code, Outlook, Release Date, Province, Economic Region Code/Name; the HTML narrative column is skipped). Ratings map one-to-one to Very limited..Very good; `Undetermined` is omitted (missing). Kept: the economic regions our places use plus province rows (code = PRUID x 100, e.g. 5900). Edition 2025-2027: 43,860 rows; 24,252 kept for our geographies; 15,748 rated, 8,504 undetermined (35 percent missing); 503 of 516 unit groups have at least one rating. An unknown rating label or changed columns stops the build for manual review. A new edition (e.g. 2026-2028) is picked up automatically by name; `freshness.py` reports it as `newer_available`.
No stable official per-occupation Job Bank outlook URL (by NOC) could be verified (`/marketreport/outlook-occupation/<noc>/...` returns 404; Job Bank uses internal ids), so the app does not link to individual outlook pages.

## Job Vacancy and Wage Survey

`vacancies.py` reads both tables through `read_table` (streamed from the cached WDS zip). Table 14-10-0441-01 supplies the
all-occupation region series (vacancies, payroll employees, rate, offered wage); the seasonally adjusted sibling 14-10-0398-01 has no
wage and was not used, so every series here is unadjusted: compare a quarter with the same quarter a year earlier. Table 14-10-0444-01
(824 NOC members: unit groups plus minor, sub-major, major groups and broad categories) supplies occupation cells for our places'
primary economic regions and their provinces (latest quarter only). Region matching is by DGUID (`2021S0500` + ER code; provinces
`2021A0002` + PRUID); a place whose region is missing from the table stops the build. StatCan's seven combined regions affect none of our places.

Definitions (Statistics Canada footnotes): a job is vacant when it is vacant on the reference date (or will become vacant that month), has tasks to do
and the employer is recruiting from outside the organization. The offered wage is the average hourly wage offered for vacant positions, excluding overtime, tips, commissions
and bonuses; when a range or several wages are advertised the lowest is reported. Quality A (excellent) to E (use with caution) is kept; F (too unreliable), `x` (suppressed) and `..` (not available)
become missing. Published vacancy counts are multiples of 5; a published 0 is kept (rounds to zero). Only an average wage is published: no median offered wage, and no
occupation-level vacancy rate or payroll employees.

Occupation level (per place, vacancies and wage resolved separately): unit group first, else minor group, sub-major group, major group, broad category; at each level the
economic region before the province. Across our 31 places x 516 unit groups, 5,468 vacancy counts (34 percent) are at the exact unit group and 15,313 (96 percent) exist at some level;
8,549 wages (53 percent) are at the unit group and 15,449 (97 percent) exist at some level. Coverage is much lower in small regions: Toronto 289 / 516 unit-group counts and 403 wages,
Vancouver 188 and 346, Calgary 157 and 305, Halifax 104 and 188, Charlottetown 15 and 44, Whitehorse 5 and 26, Iqaluit 2 and 6. The level and geography used are stored with each value and shown in the app.

Run on its own: `python3 -I pipeline/work/vacancies.py` (writes `data/processed/work/vacancies.json`); `run.py` also writes the observations, series, metrics and sources.
Tests: `python3 -I pipeline/tests/test_vacancies.py`. A newer quarter is reported by `freshness.py` (StatCan release time) as `newer_available`.
