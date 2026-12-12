# Data contract and workstream ownership

The TypeScript types in `src/types/contract.ts` are the contract. This page
explains how pipelines produce data in that shape and who owns which paths.

## Flow

```
official source ──► pipeline/<domain>/*.py ──► data/raw/ (cache, git-ignored)
                                         └──► data/processed/<domain>/*.json (committed, contract-shaped)
pipeline/build_app_data.py (lead) ──► public/data/*.json (what the app loads)
```

Run any pipeline script from the repository root with `python3 -I pipeline/<domain>/<script>.py`.
Scripts add `pipeline/` to `sys.path` themselves and import shared helpers:

```python
import sys; from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.fetch import fetch, fetch_json, fetch_text        # cached, locked, bounded retries
from common.statcan import read_table, cube_metadata, flags_for, clean_value, source_record
from common.contract import obs, geo, load_places, write_processed
```

## Files each data workstream writes (`data/processed/<domain>/`)

| file | type | notes |
|---|---|---|
| `sources.json` | `SourceRecord[]` | one per table/file actually used; ids like `statcan-46-10-0092-01`, `cmhc-rms-2026`, `jobbank-wages-2026` |
| `metrics.json` | `MetricDef[]` | ids are `snake_case`, prefixed by domain (`rent_`, `wage_`, `lfs_`, `imm_`, `clim_`, `pop_`, `lang_`, `commute_`, `cost_`) |
| `observations.json` | `Observation[]` | latest value per place × metric (plus a few comparison periods if useful). One row per `(placeId, metricId, period)`. |
| `series.json` | `Series[]` | time series / monthly normals for profiles and charts |
| `insights.json` | `Insight[]` | 1–2 explorations per workstream, 2–4 findings each, chart-ready `ChartSpec`s |
| `README.md` | text | what was ingested, how to refresh, limitations |

Domain extras: geo → `places.json` (`Place[]`, verified), `canada.topo.json`;
work → `occupations.json` (`Occupation[]`), `wages.json` (`WageTable`), `outlooks.json` (`OutlookTable`), `vacancies.json` (`VacancyTable`);
immigration → `programs.json` (`ProgramRecord[]`).
The [Study contract](#study) covers the eleven detail files used by school,
occupation, permit, cost and student-budget views.

## Rules

* **Place ids are permanent** (`pipeline/places_seed.json`). Join on official
  codes (CMA/CA `id`, DGUID, ER code), never on fuzzy names alone.
* **Geography honesty.** `Observation.geo` is the geography the number is
  really for. Toronto CMA values are Toronto-CMA values (Mississauga is a
  search alias, not a separate statistic). Economic-region values carry
  `regional_value`; provincial values carry `provincial_value`. Ottawa and
  Gatineau are the Ontario and Quebec parts of CMA 505; use part-level values
  when published, otherwise CMA-wide values flagged `cma_wide`.
* **Missing stays missing.** `value: null` + a flag (`suppressed`,
  `too_unreliable`, `not_available`). Never zero-fill; never interpolate.
* **Keep the source's meaning.** Units, scalar factors (convert to units and say
  so in `transformations`), reference periods, seasonal adjustment, nominal vs
  constant dollars, hourly vs annual, individual vs household, gross vs net,
  employed-worker wages vs advertised pay.
* **Rank only comparable values** (same metric, same period, same method).
  The app uses `src/lib/comparability.ts`: only observations matching a place's
  CMA, CA, CMA part or municipality can enter a city ranking. Broader regional,
  provincial, station-proxy and MBM-region values remain labelled context.
  Dedicated station, province and economic-region layers compare their own
  geographies and label them explicitly. Places sharing a geography share the value.
  Geography levels, units, periods and methodology/source cohorts stay separate.
* **Findings are computed, not written from memory.** Each `Finding` cites
  `sourceIds`, `placeIds`, and a `calc` string precise enough to reproduce.
* **Never invent fallback statistics.** If a source fails, keep the previously
  retrieved snapshot (with its date) or leave the gap.

## Wage and MBM provenance

`WageTable.byNoc[noc][geoKey]` retains the compact `[low, median, high, annualFlag]`
tuple. `metadata[noc][geoKey]` records the cell's `referencePeriod`, `methodology`
and optional source label. The table-wide `referencePeriod` summarizes the
available periods; it must not replace a record's own period. Absent per-cell metadata means
unknown provenance. Annual and hourly values are labelled separately; regional
wages are not ranked as city measurements.

MBM observations carry `referenceHouseholdSize`. Scaling uses
`threshold × sqrt(householdSize / referenceHouseholdSize)` before dividing an
annual amount by 12. The reference is four people for the general basket and
five for Nunavut. Keep the MBM geography, year and methodology with the value;
exclude its shelter component when separately adding rent to a budget.

`ProgramRecord.jobOfferRequired = 'conditional'` means that the source states
an alternative, explained by `jobOfferNote`. FSTP accepts a qualifying job offer
or a certificate of qualification; this must never render as an unconditional
job-offer requirement. `/immigration?program=<id>` opens a specific record.

## Complete scenarios and navigation

New complete scenario links carry `scenario=1`. All omitted personal fields
are reset to defaults, including custom MBM, monthly and one-time expenses.
Legacy links containing household/personal fields are treated the same way.
Plain city, occupation and housing navigation is not a complete scenario and
can retain this browser's budget. Compatible public context is carried between
Explore, Compare and Budget. The public `student=1` parameter selects the study
budget, for example `/budget?place=halifax&student=1` or
`/compare?compare=toronto,halifax,winnipeg&student=1`. Compare’s “Edit on
Budget” transfers the scenario through the browser’s local budget store and
opens a public address.

Budget’s “Share these numbers” generates a complete link. In Compare, selecting
“Include the complete budget scenario in this page’s link” puts it in the page
address. Both actions let a recipient read the amounts, including income,
savings, rent, expenses, application settings and any applicable tuition quote.
The source application stores ordinary edits locally. Budget shares carry only
the active school quote. Compare shares carry a quote only when its place is in
the selected comparison and its program level matches the scenario.

## Immigration publication feed

`src/types/updates.ts` defines `public/data/updates.json`, an independent feed
preserved by statistical builds. Schema v1 holds three IRCC source statuses.
The reader accepts v1 and v2. Refresh validates the previous snapshot and writes
v2 with all three federal and four provincial source statuses.

Every entry carries its publisher URL, source ID, content hash, first-seen and
last-check times. `publishedAt` carries the publication date for notices and the
reported round date for draws. Federal Express Entry records include the official
round number, category, invitation count and CRS cutoff. Provincial round IDs use
the source and invitation date because all rows share the same results URL.
Provincial notices use the official article URL for identity.

Each source reports the most recent attempt, last successful check and retained
coverage. An unavailable source preserves its existing records. Meaningful changes
update the same record and set `contentChangedAt` to the time of observation.

## Ownership (avoid concurrent edits)

| path | owner |
|---|---|
| `src/types/`, `src/data/`, `src/config.ts`, `src/nav.ts`, `src/App.tsx`, `src/main.tsx`, `src/adapters/`, `package.json`, `vite.config.ts`, `pipeline/common/`, `pipeline/build_app_data.py`, `pipeline/places_seed.json`, `public/data/` | lead |
| `pipeline/housing/`, `data/processed/housing/` | A — housing & costs |
| `pipeline/work/`, `data/processed/work/` | B — employment & earnings |
| `pipeline/immigration/`, `data/processed/immigration/` | C — immigration |
| `pipeline/geo/`, `data/processed/geo/` (incl. climate & census) | D — geography & everyday life |
| `pipeline/regulation/`, `data/processed/regulation/` | F — regulated professions |
| `src/components/`, `src/pages/`, `src/charts/`, `src/styles/`, `src/lib/`, `public/fonts` | E — design & interface |

Need a dependency or a change to a lead-owned file? Write it in your final
report; the lead applies it.

## Conventions the interface relies on

* **Metric families.** Variants of one measure share `dims.family`; the
  housing-type control switches `dims.unitType` within a family. Unit types use
  Canadian terms: `Room`, `Studio`, `1 bedroom`, `2 bedroom`, `3 bedroom+`.
  e.g. `rent_asking_1br` → `dims: { family: 'rent_asking', unitType: '1 bedroom' }`.
* **Map layers** are metrics with `mapLayer: true`, grouped by `category`.
  The profession layer is virtual: the UI reads `wages.json` for the chosen
  NOC and each place's `geo.economicRegions[0]` (falling back to the province
  only when the ER cell is missing, flagged `provincial_value`).
* **Geometry** `public/data/geo/canada.topo.json` (WGS84 lon/lat, TopoJSON):
  object `provinces` (properties `code` 'ON', `pruid` '35', `name`) and
  optional object `cmas` (properties `placeId`, `cmaId`, `name`, `level`).
  Projection in the UI: Statistics Canada Lambert conformal conic
  (standard parallels 49°N and 77°N, central meridian 91°52′W).
* **Chart-ready insights.** `ChartSpec` points use `x` (category or period),
  `y` (value), optional `y0`/`y1` (ranges), `placeId` (enables highlighting and
  links). Periods sort lexicographically ('2024-Q4' < '2025-Q1').

## Employment outlooks (`outlooks.json`)

ESDC / Job Bank 3-year employment outlooks (type `OutlookTable`, `src/types/outlooks.ts`):

```
{ sourceId, edition: "2025-2027", released: "2025-12-08", releasedFrom: "2025-11-17",
  scale: [{id, label}] /* worst -> best, as published: Very limited, Limited, Moderate, Good, Very good */,
  geos: { "<erCode>|<provinceCode>": GeoRef },
  byNoc: { "<noc>": { "<geoKey>": <index into scale 0..4> } } }
```

A missing cell means ESDC published "Undetermined" (or no row); never zero-filled. Keys are economic-region codes of
our places' `geo.economicRegions` and province codes (PEI and the territories have only their single region). The UI takes
`geo.economicRegions[0]` first and falls back to the province, flagged. The Explorer layer `noc_outlook` uses value =
index + 1 with unit `rating` (UI-only); province fallbacks are shown but not coloured. `check_app_data`/`build_app_data`
reject unknown geos and out-of-range indexes. The freshness family is `jobbank-outlooks`.

## Job vacancies and offered wages (`vacancies.json`)

Statistics Canada Job Vacancy and Wage Survey (JVWS), type `VacancyTable` (`src/types/vacancies.ts`). Quarterly, **not seasonally
adjusted**, NOC 2021, economic regions (ER 2021) and provinces. Quarter labels follow the app convention (`2026-Q2` = StatCan
REF_DATE `2026-04`, April to June).

```
{ sourceId: "statcan-14-10-0441-01", occupationSourceId: "statcan-14-10-0444-01",
  frequency: "quarterly", seasonalAdjustment: "unadjusted",
  latest: "2026-Q2", occupationPeriod: "2026-Q2", released: "2026-09-15",
  periods: ["2022-Q3", ..., "2026-Q2"],                      // 16 quarters, oldest first
  geos:   { "<erCode>|<provinceCode>": GeoRef },             // ER code '5920' or province 'BC'
  region: { "<geoKey>": { vacancies: (n|null)[], employees: (n|null)[], rate: (pct|null)[], wage: (CAD/h|null)[],
                          vacanciesQ: "AAB.F...", employeesQ, rateQ, wageQ } },   // one char per period
  classes: { "<code>": "<title>" },                          // titles of the parent groups used as fallbacks
  byNoc: { "<noc>": { "<erCode>": [ vacancyPart|null, wagePart|null ] } } }
vacancyPart / wagePart = [ classificationCode, value, qualityLetter, scope ]   // scope 0 = economic region, 1 = province
```

* Quality: `A`..`E` as published by Statistics Canada (`E` = use with caution; shown with `use_with_caution`). In a `*Q` string
  `F` = too unreliable to publish, `x` = suppressed, `.` = not available; the matching value is `null`, never 0.
* Occupation level: `classificationCode` is the occupation's own unit group (5 digits) or the nearest published parent
  (4 minor group, 3 sub-major group, 2 major group, 1 broad occupational category), so `noc.startswith(code)`. The vacancy count and
  the wage are resolved separately (Statistics Canada often publishes a wage for a unit group whose count is too unreliable).
  Order: most detailed level first; at the same level the economic region before the province (`scope`). Regions that are a whole
  province or territory (PEI, Yukon, NWT, Nunavut) have no province lookup. Cells exist only for each place's primary economic region.
* A vacancy count may be a published `0` (counts are rounded to the nearest 5); an offered wage is never 0. There is no
  occupation-level vacancy rate or payroll count, and no median offered wage, in the survey tables.
* Offered wage = average hourly wage employers offer for vacant positions (the lowest value when a range is advertised;
  excludes overtime, tips, commissions, bonuses). It is **not** the Job Bank wage of people employed in the occupation; the UI shows
  both side by side and never merges them.

Explorer layers `jvws_vacancy_rate` (percent) and `jvws_offered_wage` (CAD_hour) and the non-layer metric `jvws_job_vacancies` use
the normal metric/observation path: one observation per place for its primary economic region, `geo.level = economic_region`,
flag `regional_value`, period = latest quarter, source `statcan-14-10-0441-01`. Because the metric's own `geoLevel` is
`economic_region`, the explorer ranks these regional values (places sharing a region share a value); every other layer still treats
`regional_value` as context only. Per-place series `jvws_vacancy_rate:<placeId>` and `jvws_offered_wage:<placeId>` hold the history.
`build_app_data` validates sources, geos and aligned history; `check_app_data` checks quality-letter/null agreement, parent codes,
mixed levels and layer coverage. The freshness family is `jvws` (both tables are checked against StatCan release metadata).

## Regulated professions (`regulation.json`)

`data/processed/regulation/{regulation,sources}.json` are built offline by `pipeline/regulation/run.py` from the curated,
citation-carrying `pipeline/regulation/records.json` and `pipeline/regulation/professions.json`. See [Professional licensing](PROFESSIONAL_LICENSING.md). The publisher `build_app_data.py` writes `public/data/regulation.json` (plus
`generatedAt`) and merges the SourceRecords (ids `reg-*`). Types: `src/types/regulation.ts`.

```
{ schemaVersion: 1, generatedAt, asOf, jurisdictions: ProvinceCode[13],
  pathways: {[id]: {title, recognition?, practice?, exams?, language?, fees?, timing?, abroad?, evidence: sourceId[]}},
  requirementTypes: [{id, label, meaning}], statusTypes: [{id, meaning}],
  occupations: [{noc, title, group, groupId, variant?, variantLabel?, note?, jurisdictionsCovered[], jurisdictionsNotResearched[]}],
  records: [{noc, jurisdiction, variant?, status, requirement|null, regulator?{name,url,notReadable?}, protectedTitles?[],
             supporting?: sourceId[], pathways?: pathwayId[], internationalRoute?{summary,url}, tradeRoute?{rule, recognition, exams, fees, timing,
               sources:[{id,title,url,lastChecked}]}, notes?, sourceId, sourceUrl, sourceRead, lastChecked, groupId}] }
```

* `occupations[].note` holds caveats that apply to every record of a group (scope, mapping assumptions); record `notes` are specific to one province or territory.
* Key: (`noc`, `jurisdiction`, `variant`). A `variant` marks rules for one kind of work inside a NOC: `cannabis-retail-store-worker`
  (64100, licensed cannabis stores only) and `behaviour-analyst` (41301; the NOC 2021 examples do not list behaviour analysts,
  so that mapping is Northward's assumption). Engineers are the 12 professional-engineering unit groups 21300-21399; software
  engineers (21231) are `varies`/`title_protection`.
* `tradeRoute` scopes the experienced-worker pathway to a named trade variant. Only explicitly reviewed jurisdictions
  have records. The compulsory trade list supplies the primary citation. Further sources identify the program,
  exam and fee pages. Each link carries its own review date. Application review estimates exclude time to certification.
* `status`: `regulated` (an official page says a licence, registration, certificate, classification or mandatory training applies),
  `varies` (depends on role/employer or covers part of the workforce), `not_regulated` (an official source says no requirement; none
  recorded yet) and `unknown` (not confirmed from an official page we could read; `notes` says why, the regulator link is kept when known).
  `unknown` is never shown as unregulated. `requirement` values and labels are in `requirementTypes`
  (licence, registration, certification, classification, qualification, compulsory_trade, mandatory_training, title_protection, listing, none).
* `sourceRead` is false when the cited page refused automated access; such a record can only be `unknown`, and `regulator.notReadable` marks a regulator whose own site could not be read (identity and title protection then come from a page that was read, e.g. Engineers Canada). The UI says "checked", not "page read", for them.
* Facts come only from pages the pipeline could read; search-engine snippets are never a source. Pages that refused automated access
  (HTTP 403) are recorded in `sources.json` with status `partial`, and never worked around.
* Freshness: sources are hand-read, so `freshness.py` reports them as `manual_update_required`, with a "Review due" note when the
  read is more than 180 days old. The occupation page repeats "Review due" next to the read date.
* Checks: `pipeline/tests/test_regulation.py` (offline) and the regulation block of `check_app_data.py` (shape, documented values,
  NOCs exist, 13 jurisdictions, sourceUrl + lastChecked, regulated -> regulator, unique keys, unknown explains itself).
* UI: the occupation page section `licensing` (province of the chosen place highlighted, all 13 listed; occupations with no records say
  so and link to Government of Canada foreign credential recognition guidance). Jobs-page badges come from per-posting mapping in
  `src/lib/regulation.ts` (`regulationTarget`/`recordAppliesToRole`: ECE field -> 42202, but no Ontario, Yukon or PEI educator badge on assistant (ECA) roles or on a header that covers assistants, because Ontario registers educators; SNDL keyholder/store supervisor/store manager -> cannabis variant, never bare 'supervisor';
  titles naming a behaviour analyst or BCBA -> behaviour-analyst variant) and only appear for `regulated` or `varies` records in the posting's province.

## Application routes (jobs)

* `/jobs` — directory; `?field=`, `?collection=`, `?area=<placeId>`, `?q=`. Shows "Outlook, pay and requirements for this occupation" when
  the field/collection maps to one NOC (curated in `src/lib/occupationLinks.ts`: `ece` and its two sources -> 42202; others
  are deliberately unmapped and the reasons are documented there).
* `/jobs/occupation/:noc?place=<placeId>` — occupation profile (sections: outlook, wages, vacancies and advertised pay, licensing and regulation, openings, Search Job Bank). Unknown codes show a search.

## Explorer URL parameters

`/?metric=<metricId>|noc_wage|noc_outlook|rent_share&unit=room|studio|1br|2br|3br&noc=<NOC>&month=01..12&region=<RegionCode>&province=<code>&place=<placeId>&compare=a,b,c&highlight=a,b,c&from=<finding headline>`

* `noc_wage` — virtual layer: Job Bank median wage for `noc` in each place's primary economic region.
* `noc_outlook` — virtual layer: ESDC employment-outlook rating for `noc` in each place's primary economic region.
* `rent_share` — virtual layer: asking rent for `unit` ÷ gross monthly pay for `noc` (37.5 h/week assumption, before tax).
* `month` — month selector for metric families that carry `dims.month`.

## Study

The shared build merges the domain’s `sources.json`, `metrics.json`, `observations.json` and `insights.json` into application data. The five Study metrics have neutral polarity and refer to the actual measured CMA, provincial CMA part, CA or CSD. The manifest lists the eleven additional files under `public/data/study/`. Pages request the details they use. Budget, Compare and city profiles read the provincial or territorial international tuition mean, where published, from the compact `student-budget.json`. The `international-students` insight publishes each finding’s source IDs and calculation. [Study types](../src/types/study.ts) · [Cost types](../src/types/study-costs.ts) · [Sources and coverage](STUDY.md)

`study/municipal.json` carries five standard observations for each additional CSD. Join by `placeId`, `metricId` and the principal CSD DGUID. The original 31 profiles keep their Study observations in the shared matrix. The map and Compare use the combined explorer index of 143 places.

City profiles request the school and permit files when the Study section approaches the viewport, when a visitor activates its loading control or when a link opens the profile at `#study`.

### Schools and policy

`schools.json` identifies institutions by trimmed `dliNumber` from `ircc-dli`. Each record preserves `name`, all published `names`, the `provinces` array and the publisher’s `publicPrivate` label. A school listed under multiple provinces has a null singular `province`. Exact province/name matches in `ircc-dli-institution-types` supply `institutionType` when all listed provinces yield one stated type. Otherwise it is null.

Each campus keeps its `institutionName`, `province`, original `sourceCity` and `campus` string. A multi-city row can yield several `city` components. Each carries `matchStatus`, nullable `csdId` and nullable Northward `placeId`. The campus’s own `pgwpListed` and `pgwpPrograms` (official text and a nullable details URL) determine local counts. A school-level listing covers at least one published campus. Retain the edition `sourceUpdated` and retrieval time alongside the listing. IRCC evaluates the specific program and application.

`study_dli_count` and the map layer `study_dli_pgwp_count` count distinct DLI numbers within each place, including the separate provincial parts of Ottawa–Gatineau. Where an unresolved label could add a school, an observed count carries `use_with_caution`, and an otherwise unobserved count is null with `not_available`. Iqaluit has a verified zero for both school counts in this edition. `match-report.json` distinguishes matched, outside-coverage, ambiguous and unresolved city labels and records unmatched institution types. `/study/schools` and `/immigration/study` accept `q`, `province`, `place`, `sector`, `type`, `pgwp` and `page`. The Immigration entry selects the listed-program filter by default.

`policies.json` records each claim’s `sourceId`, IRCC URL, supporting quotes, source page date, human review date (`checkedAt`), `reviewDue` 90 days later and `needsReview`. The eight claims in this edition were reviewed December 12, 2026, with review due March 12, 2027. The `ircc-study-policy-*` source IDs distinguish manual interpretations from automated directory checks. The official link remains available when a changed edition requires review.

### Fields and education by occupation

`study/pgwp-fields.json` preserves every row in IRCC’s five-column field table, including repeated codes across categories and distinct application-date conditions. CIP identifiers are strings. A missing class in the 2021 hierarchy has null parents. Parsed date windows retain their before/after boundary. The `fields` section of the matching report distinguishes official rows, unique classes and unclassified codes.

Join on the six-digit `cip` (printed `NN.NNNN`) for the program class and on `category` plus `cip` for an IRCC row. `ircc-pgwp-fields` supplies the title and verbatim `studyPermitEligibility` and `pgwpEligibility` cells. The corresponding `*Windows` field is null when no unambiguous date list was parsed. Read the original cell in that case. `statcan-cip-2021` provides each class’s two-digit `series` and four-digit `subseries` with their official titles.

`study/occupation-fields.json` holds Canada-wide estimates from the 2021 Census for ages 25–64. `byNoc` separates college/CEGEP or other non-university credentials from bachelor’s degrees or higher. Each series has a count, a share of all fields for that occupation and credential, confidence bounds for the count, and verified CIP prefixes for its membership. The published minimum is 25 people and 1%. IRCC’s dated list and the Census describe separate populations. The UI links exact codes within a series, including the published split members of series 30. On a weekly refresh the pipeline reuses the static Census slice. `npm run study:refresh:census` rebuilds it from the original archive.

`study/detailed-fields.json` is a separate national 2021 Census slice from `statcan-98-10-0403-01` across qualifications, ages 25–64. The tuples in `pairs` hold NOC, four-digit CIP, count, lower and upper 95% confidence limits. It retains the union of the five leading fields per occupation and the five leading occupations per field with a minimum count of 25. Sort by count in the requested direction and reapply the limit. The field links use the verified four-digit parent of a listed six-digit IRCC class. The Census cannot identify the exact program or determine licensing.

`/study/fields` accepts `?noc=`, `?q=`, `?category=`, `?place=` and `?page=`. `/jobs/occupation/:noc#study-routes` links to the selected occupation’s national fields.

The source is `statcan-98-10-0447-01`. `byNoc[noc].college` and `.bachelors` each have a nullable `total` and a list of retained field estimates. `countFlags` records source rounding. `unavailableSeries` identifies source-missing counts independently of the display thresholds. A missing confidence limit is null with its own flags. `cipPrefixes` selects only classified IRCC members nested within that Census group. The official alternative classification supplies the boundaries for split fields. The Census groups NOCs 00011–00015 into 00018, precluding an individual breakdown for those five occupations. The crosswalk gives broad educational context across credentials. The school can confirm the actual qualification and program code.

### School-location permit flows

`study/permits.json` holds monthly post-secondary permit flows from January 2016. `ircc-study-permits-dli` measures holders whose permit took effect, including renewals, by the institution’s province or territory. The monthly sum can count one person more than once. Student residence and enrolment cannot be recovered from this workbook. `months` indexes each place's `monthly` and `rolling12` arrays and each province or territory’s intended-destination series (`ircc-study-permits-province`). The first eleven rolling points are null. `annual` uses IRCC's separately published institution totals for complete calendar years. All historical school-location estimates use the campus directory identified by `directoryDate`.

For the 112 additional municipalities, `municipal.byPlace` uses the same fields as `byPlace`. The two series arrays hold offsets into the shared `municipal.points` dictionary. Offset zero references null for an incomplete rolling window. A measured zero is a separate point with its own flags.

For a place, `low` is the visible count from exclusively local schools. `exclusiveHigh` adds their suppressed cells at five each. `inclusiveLow` includes visible counts from schools with a shared or uncertain footprint, and `high` includes all their possible suppressed counts. The limits describe the matched schools. The upper limits for different cities can overlap. `multiCampus` lists each contributing institution and its whole-school volume. A missing source cell leaves its affected endpoint open. A place without matched school rows has null endpoints. `suppressedCells` and `missingCells` retain the distinction.

The observations `study_permits_12m`, `study_permits_per_1000` and `study_permits_change` publish their lower bounds. Rates use the same-area `pop_estimate`, with its source and period. Change compares the rolling flow against the published calendar 2023 count and propagates uncertainty in both periods. IRCC values carry `preliminary` and `rounded`. A suppressed contribution adds `suppressed`. Suppression wider than 10% of the inclusive upper bound adds `use_with_caution`. An open range or a width above 25% of the upper bound adds `partial_coverage`. The map uses dashed outlines for partial places with a measured lower bound. These are listed separately from ranked rates. `/study/students?place=toronto&permitSeries=monthly` selects a place and series. The table and CSV carry the campus edition used for historical matches.

The permit section of `study/match-report.json` identifies unmatched workbook names and their volume. Coverage divides matched school rows (with a suppression interval) by the sum of published national monthly totals over the latest twelve months. IRCC rounds each cell separately. National flow and the sum of school details can therefore differ. A separate IRCC file groups holders by their province or territory of intended destination. Existing links use `permitSeries=province` for all 13 jurisdictions. In chart downloads, the CSV series, geography and filename distinguish `territory` (YT, NT and NU) from `province`.

An explicit workbook zero stays zero. Each `--` contributes the interval 0–5. A blank makes the affected aggregate unknown. Values and flags travel together into the table and CSV. Per-1,000 rates multiply each flow endpoint by 1,000 and divide by the latest positive July 1 estimate from `statcan-17-10-0148-01` for metropolitan areas and agglomerations or `statcan-17-10-0155-01` for CSDs of the same geography and vintage. Change uses `100 × (latest.low / baseline.high − 1)` through `100 × (latest.high / baseline.low − 1)` and requires a positive lower baseline and complete bounds. The map distinguishes a coloured, dashed lower-bound marker from a hollow marker with no measured rate.

The reviewed legal-name and campus evidence used to attribute permit flows is part of the source contract. If a required supporting document becomes unavailable or changes so its recorded evidence cannot be verified, the refresh reports that source and retains the last valid Study snapshot.

### Tuition and graduate income

`tuition.json` stores series by `geo`, `level`, `studentStatus` and `fieldId`, with the source ID, WDS coordinate and vector. Points align with the academic years in `periods`. The source tables are `statcan-37-10-0045-01` for Canadian and international overall means (`fieldId: null`), `statcan-37-10-0005-01` for international undergraduate fields and `statcan-37-10-0006-01` for international graduate fields. Each point keeps `value`, original `status` and `symbol`, and normalized `flags`. A missing coordinate for a series/year is null with `status: "not_published"` and `not_available`. Official `..` or `...` means unavailable, `x` means suppressed and `F` means too unreliable. Preliminary and revised flags can accompany numeric values.

Amounts are enrolment-weighted, current-dollar means for full-time degree programs at publicly funded degree-granting institutions. Each table’s period, release, retrieval time and preliminary years travel in `tables`. The published geography is Canada or a province/territory. The series runs from 2016/17 through preliminary 2026/27. Yukon’s latest international means are unavailable. NT and NU have no geographic member. Graduate programs mix eight- and twelve-month fees. The overall graduate mean excludes regular and executive MBAs, and TLAC excludes hospital residency programs.

`tuition.byCip[cip]` gives arrays of published tuition field IDs separately for undergraduate and graduate levels. The correspondence uses the most specific verified Appendix A entries in `statcan-tlac-guide`, qualified by the official CIP class and program wording. `matchedPrefixes`, optional `credentialEvidence` and `reason` explain the result. Preserve an empty array or multiple possible members when the program details do not determine a single field. The published fee describes the whole reporting group. `match-report.tuition` provides coverage by level and geography, plus unallocated classes and reasons.

`outcomes.json` uses the most recent cross-section at each horizon. Table `statcan-37-10-0281-01` measures the 2022 class after two years and `statcan-37-10-0279-01` measures the separate 2019 class after five. Both measure 2024 income in 2024 constant dollars. Geography identifies the public institution of graduation. `TE` means the three Territories combined. The population is ages 15–64 at graduation, total gender, reporting employment income in linked Canadian tax data and outside full-time study in the earnings year.

Look up `horizons["2"|"5"].cells["geo.qualificationId.fieldId.studentStatus"]`, for example `ON.7.1.international`. Status `all` means Canadian and international graduates together. Each pair keeps its shared seven-member coordinate, separate count/median vectors when published, statuses, flags and any symbols. `coordinateMembers` identifies the final WDS statistic member for each measure. Counts are randomly rounded and include zero earners. Medians exclude zero earners and are rounded to $100. A published zero remains numeric. A suppressed median is null with `x`/`suppressed`. A statistic absent from a published pair is null with `not_published`/`not_available`. An absent pair has no estimate.

`outcomes.byCip[cip].fieldIds` uses `statcan-cip-2021-alternative` to identify broad and narrow WDS members by code and parent. For example the “Education” members have WDS IDs 2 and 3 and classification codes 1 and 13 respectively. Follow `professionalQualificationId` and its footnote where published. Missing mappings carry a reason in the record and appear in `match-report.outcomes`. The cost explorer retains the selected province, qualification and field in its URL, and labels each horizon, population and actual geography.

### Student budget and publication

`student-budget.json` contains the latest international overall tuition point for each published province/territory and level in `byProvince`, with its academic year, price basis and flags. An actual school quote may override the fee for its place and program level. For other credentials or unavailable provincial means, the fee stays unknown until the user enters a quote.

When a tuition reserve is enabled and the fee is unknown, the monthly total and balance are unavailable. The breakdown shows a known monthly subtotal, names the missing tuition input and calculates each line’s share against that subtotal.

`permitFee` models one student application. Biometrics depend on the user’s selection (unknown, none, individual or eligible family applying together). First-year tuition, the permit and applicable biometrics enter one-time costs. The optional monthly reserve is next year’s tuition provision at one twelfth of the selected fee. The living-expense comparison uses savings after entered one-time costs, the accompanying family size including the applicant, `familyMinimums[people − 1]` for one through seven and `additionalPerson` for each further person. The table is annual, excludes tuition and transportation, and applies outside Quebec from `effectiveFrom`. Quebec uses a separate MIFI referral with no numeric minimum. Fee, funds and work references carry the IRCC edition, review due date and status. Fees or funds marked for review leave the corresponding comparison unavailable. [Complete scenarios and navigation](#complete-scenarios-and-navigation)

In `sources.json`, a source may carry a labelled HTTPS `referral` with its own `url`. For `ircc-study-quebec-referral`, the primary URL, release and retrieval date belong to the verified IRCC page. The secondary URL opens the MIFI schedule. The budget keeps the provincial `sourceUpdated` and `retrievedAt` null while that schedule is unverified.

Use `manifest.json` for observation periods, `sources.json` for publisher, terms, release, retrieval and transformations, and `freshness-checks.json` for machine or manual check status. A domain or validation failure in staged publication retains the previous data and writes a separate `refresh-status.json`. For an official input failure, `errors[].sourceFailures` records the source ID, canonical URL and reason. The incident survives a later successful publisher probe. [Study runbook and recovery](../pipeline/study/README.md)
