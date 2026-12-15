# to Canada

An English-language explorer of Canadian cities for people deciding where to
move, what work to pursue and what life they could afford — with city statistics drawn from
official open data (Statistics Canada, CMHC, ESDC Job Bank, IRCC, ECCC and
provincial/community program pages). Set
`VITE_PRODUCT_NAME` to change it.

Independent project. Not affiliated with the Government of Canada or any
organisation whose data it uses.

Ottawa neighbourhood datasets are publicly available from the
[Ottawa Neighbourhood Study](https://ons-sqo.ca/) (accessed December 12, 2026).
By accessing them you agree to the [ONS Terms of Use](https://ons-sqo.ca/ons-terms-of-use/).

## What's in it

* **[My Canada Plan](docs/MY_CANADA_PLAN.md)** (`/plan`) brings your budget, timeline,
  careers, program checks, saved jobs and local services together. Compare named
  plans saved in this browser and print the active plan or save it as a PDF.
* **[Family & Children](docs/FAMILY.md)** (`/family`) covers age-specific child care,
  benefits, health coverage and family criteria for city selection. The interactive
  public school and district map covers British Columbia.
* **[Career Explorer](docs/CAREER_EXPLORER.md)** (`/jobs/careers`) compares cities and
  two job offers using occupation-specific data, local payroll and the same budget.
* **[Immigration Explorer](docs/IMMIGRATION_EXPLORER.md)** (`/immigration/explorer`)
  checks selected published criteria, settlement funds, CRS scenarios and recent
  draws. Check the sources and missing conditions before making decisions.
* **Explore** (`/`) — an interactive SVG map of Canada (StatCan 2021 boundaries,
  Statistics Canada Lambert projection) with 143 places. Metric layers include rents,
  vacancy, CPI rent, MBM, unemployment, wages by occupation, rent as a share of
  gross pay, PR admissions, census language/commuting and monthly climate normals.
  Explore also offers a profession lens over 516 NOC 2021 occupations, housing-type and month
  switches, region/province filters, city search (including municipalities
  inside a CMA), a synchronised ranked list, question presets, and a detail
  drawer / mobile sheet that keeps the map in view.
* **City profiles** (`/place/:id`) — key facts, computed tradeoffs, wages for the
  chosen occupation (economic region vs province vs Canada), labour-market
  trend, rents (asking vs CMHC vs paid), MBM basket, climate, language and
  commuting, immigration context and programs, job-search links and sources.
  The 112 additional municipal profiles show available local evidence and
  clearly identify broader rental survey areas and [provincial health data](docs/HEALTH_ACCESS.md).
* **Find My City** (`/find-my-city`) — adjust a household budget and weights
  for the selected profession, public transit and winter climate. Each result
  explains the score and missing inputs. The default budget ranks 36 of 143 places
  (26 core and 10 extended profiles). The other 107 lack complete budget inputs.
  Transit scoring uses the full census metropolitan area (CMA) where available
  and labels principal municipality fallbacks.
* **Occupation profiles** (`/jobs/occupation/:noc?place=<placeId>`) — new: for one
  NOC 2021 unit group, ESDC's 3-year **employment outlook** (Very limited to Very
  good) for the chosen place's economic region and for every place, Job Bank wages,
  a link into the jobs directory and official Job Bank searches. Reached from the
  Jobs page ("Explore an occupation"; a curated link for early childhood educators),
  the explorer's profession lens (and its "Employment outlook" map layer,
  `?metric=noc_outlook&noc=...`) and the Work section of a city profile. A
  "Vacancies and advertised pay" section (Statistics Canada Job Vacancy and Wage
  Survey) shows the occupation's job vacancies at the most detailed level
  published (unit group, else its parent group, always labelled), the region's
  overall vacancy rate with a quarterly trend, and the average **offered** hourly
  wage next to the Job Bank median wage of **employed** workers. The explorer gets
  "Job vacancy rate" and "Average offered wage" layers (economic-region values),
  and a city's Work section shows both as tiles. A "Licensing and regulation"
  section shows, for the chosen place's province, whether the occupation is regulated,
  who regulates it, the protected titles and the route for people trained outside
  Canada, with all 13 provinces and territories listed below. It covers engineers,
  early childhood educators, cannabis store workers and (Ontario) behaviour
  analysts; anything we could not confirm from an official page we could read is
  shown as "Not confirmed", never as unregulated. Job rows for those roles carry a
  small badge such as "Certification required in BC".
* **Neighbourhoods** (`/place/:id/neighbourhoods`) — Toronto, Vancouver, Halifax,
  Victoria, Winnipeg, Québec City, Ottawa, Edmonton, Calgary and
  [12 more municipalities](docs/neighbourhoods/tracts.md). The 21 maps
  support search and within-city comparisons across 2,706 areas. Profiles cover housing, parkland,
  transport and available public amenities. Toronto includes ten sourced local
  guides; Vancouver includes 22. Census periods and geography differ by city
  (Vancouver and Winnipeg use 2016; Halifax uses census tracts; Victoria includes combined
  comparison areas); historical tenant shelter costs are not asking rents.
  Measured facts, editorial interpretation and external Hoodmaps/Reddit
  perspectives remain distinct. See [coverage and sources](docs/NEIGHBOURHOODS.md).
* **Compare** (`/compare?compare=a,b,c`) — up to three places under the same
  profession, housing type and budget scenario; dot strips on stable scales and
  a provenance-aware table.
* **Jobs** (`/jobs`) — search by role, company or location. Filter by field of
  work (for example, `/jobs?field=ece`), city area, work arrangement or source.
  The directory combines employer career boards, professional and recruitment
  job boards and six GitHub job collections.
  Results link to the original opening and credit each source. City profiles
  open the local search. The five fields cover early childhood education,
  behaviour and autism support, cannabis, project management and campaign
  management. Use `/jobs?international=1` for postings that explicitly welcome
  overseas applicants or offer work-permit support. Each result quotes its own
  hiring conditions. The occupation and overseas filters can be combined.
* **Study** (`/study`) — find an IRCC-designated school and campus in `/study/schools`,
  or look up a six-digit field of study in `/study/fields`. Immigration → Study
  (`/immigration/study`) opens the same catalogue with the PGWP filter selected.
  Check the specific program with the school and IRCC. Occupation profiles show
  what people with that occupation studied in the 2021 Census.
  `/study/students` shows permit trends at school locations and separate provincial
  intended-destination counts. The map layers show listed schools and permit lower
  bounds per 1,000 residents. Compare provincial tuition and graduate earnings in
  `/study/costs`, or open the Study section of a city profile for local coverage.
* **Budget** (`/budget`) — arrival budget: take-home income, savings, household
  size, rent or ownership, an editable asking rent, MBM-based estimates,
  itemized transport, one-time expenses and runway with and without income.
  [First-year cash flow](docs/FIRST_YEAR.md) models staggered pay, deposits and
  changes in rent and salaries. [Payroll estimates](docs/PAYROLL.md) cover
  all 13 jurisdictions for 2026 and 2027.
  `/budget?place=halifax&student=1` adds provincial tuition, application fees and
  a family-size living-expense comparison. Your amounts stay in this browser,
  including when you choose “Edit on Budget” from Compare. Budget’s “Share these
  numbers” and Compare’s complete-scenario checkbox create links that disclose
  your inputs to anyone who opens them.
* **Insights** (`/insights`) — nine data explorations (housing, arrival budget,
  wages, labour markets, immigrant income, settlement, language and daily life,
  climate and international students) with computed findings that jump to the map.
* **Immigration → Programs** (`/immigration/programs`) — a searchable reference directory of 68
  federal, provincial, Quebec and community program records from official pages
  (status shown only where the page states it), plus newcomer support links.
  Reference only: no eligibility scoring.
* **Immigration → Updates** (`/immigration/updates`) — IRCC publications, Nova Scotia program
  notices, PEI immigration news and invitation rounds from PEI and Newfoundland and Labrador.
  Filter by type or topic. Each item links to its publisher, with coverage and check status by source.
* **Immigration → LMIA History** (`/immigration/lmia`) — searchable historical
  positive LMIA employer/location records, with reporting-period, geography,
  occupation, NOC-version and stream filters.
  <!-- lmia:summary:start -->
  The committed snapshot contains **448,552 published records** across
  **40 non-overlapping reporting periods**, covering **20 June 2014–30 June 2026**.
  <!-- lmia:summary:end -->
  These are historical published rows, not unique employers, current vacancies
  or sponsorship offers. See [coverage, source-check dates and limitations](docs/LMIA.md).
* **Services** (`/services`) — all 1,908 resources in the current Awesome Canada
  catalogue, across 35 original categories and 163 source jurisdiction labels.
  Search, filters, stable entry links and pagination cover the complete snapshot.
  The [update log](https://dd-next.github.io/to-canada/services/updates) distinguishes
  source checks from content changes; Sources & credits preserves attribution.
* **Immigration → EE Calculator** (`/immigration/express-entry`) — Express Entry CRS estimate under the
  November 3, 2026 rules, including the labour market integration factor and
  a 1,270-point maximum. Five approved language tests, accompanying-partner
  factors and a complete points breakdown. Uses published IRCC criteria and
  flags known differences from IRCC’s web calculator. This is ranking, not an
  eligibility assessment. Answers are held only in page memory.
* **Immigration → EE Draw History** (`/immigration/express-entry/rounds`) — filter
  IRCC rounds by program or category and year. The chart shows historical CRS
  cutoffs. Each table row links to IRCC's instructions for that round.
  Category versions use IRCC's published names. The page shares the six-hour
  refresh and the last successful snapshot with Immigration updates.
* **Sources & methods** (`/sources`) — the source registry, a coverage matrix and
  methodology notes.

## Run it

Requires Node 20+ (tested with Node 22). No keys or live upstream calls are
needed: the app runs from the committed snapshot in `public/data/`.

```bash
npm ci --ignore-scripts
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ on http://localhost:4173
```

Serve `dist/` from any static host (a `404.html` SPA fallback is generated; set
`BASE_PATH=/sub/path/` at build time for a sub-path deployment).

### GitHub Pages

`.github/workflows/deploy-pages.yml` builds and publishes the site on every push
to `main` (or manually via *Actions → Deploy to GitHub Pages → Run workflow*).
One-time repository setup: *Settings → Pages → Source: GitHub Actions*, and keep
`main` as the default branch (the `github-pages` environment only accepts
deployments from it by default). The project site is served at
`https://<owner>.github.io/<repo>/`; the base path is taken from the Pages
configuration automatically.

## Data

Study uses nine on-demand files in `public/data/study/`. The November 23, 2026
IRCC directory has 1,099 distinct DLI numbers, 615 with at least one campus
listed as offering PGWP-eligible programs. Its March 9 field table has 1,096
distinct codes. The 2021 Census gives national education backgrounds by
occupation. IRCC’s school permit series spans January 2016–September 2026.
City estimates use the current directory for all years and have bounds when a
school serves multiple places. Only five of the 31 latest place rates are
comparable. [Study coverage, original-source examples and limitations](docs/STUDY.md)

Statistics Canada tuition covers academic years 2016/17–2026/27 in current
Canadian dollars. Graduate earnings are in 2024 constant dollars for the
separate 2022 and 2019 cohorts, grouped by location of the public institution
of graduation. Budget uses the provincial or territorial international tuition
mean, where published, or a school quote you enter. IRCC links to Quebec’s
own financial requirements.
[Study data contract](docs/DATA_CONTRACT.md#study) · [Study refresh runbook](pipeline/study/README.md)

Job Vacancy and Wage Survey (`public/data/vacancies.json`, ~0.8 MB, ~96 KB gzip): Statistics Canada
Table 14-10-0441-01 (economic regions, all occupations: job vacancies, payroll employees, job vacancy rate,
average offered hourly wage) and Table 14-10-0444-01 (job vacancies and offered wage by NOC 2021 unit group and
every parent level, by economic region and province). Both are quarterly and **not seasonally adjusted**;
latest quarter Q2 2026 (released 2026-09-15), 16 quarters of region history. Built by
`pipeline/work/vacancies.py`; quality letters A-E kept, F / suppressed / not available are missing, never 0.
Only an average offered wage is published (no median), and there is no occupation-level vacancy rate. The same
region values also feed the `jvws_vacancy_rate` and `jvws_offered_wage` map layers and per-place series.

Regulated professions (`public/data/regulation.json`, ~0.1 MB): hand-read official pages (Engineers Canada's list of
regulators and each regulator or ministry page; provincial child care, cannabis and Ontario health-profession pages),
196 records keyed by NOC x province or territory (x variant), each with status, requirement, regulator link,
protected titles, international route, notes, source URL and the date the page was read. Curated in
`pipeline/regulation/records.json`, built offline by `pipeline/regulation/run.py` (`--verify` re-fetches each source URL;
pages that refuse automated access are recorded, never worked around). Records read more than 180 days ago are reported by
`pipeline/freshness.py` as review due; they are never reported as current. See `data/processed/regulation/README.md`.

Employment outlooks (`public/data/outlooks.json`, ~144 KB, ~14 KB gzip): ESDC / Job Bank
"3-Year Employment Outlooks" (open.canada.ca dataset `b0e112e9-cf53-4e79-8838-23cd98debe5b`),
newest NOC 2021 English edition (now 2025-2027), rating per unit group x economic region
(plus province rows), built by `pipeline/work/outlooks.py`. "Undetermined" is kept as missing;
the narrative text (about 32 MB) is not republished. `data:freshness` detects a newer edition.

```bash
pip install -r pipeline/requirements.txt
npm run data:refresh   # re-run every pipeline (uses cached downloads in data/raw/), then rebuild public/data
NORTHWARD_REFRESH=1 npm run data:refresh   # force re-download from the official sources
npm run data:build     # only rebuild public/data from data/processed/
npm run data:check     # self-contained validation of the committed app snapshot
npm run data:check -- --sources # strict integration verification against raw source files
npm run data:freshness # compare every source with the publisher's latest release (add -- --strict to exit 1 when newer data exists)
node scripts/check-model.mjs   # budget and pay arithmetic checks
npm run check:crs      # offline IRCC reference cases, score bands and CRS limits
npm run updates:refresh # lightweight immigration publication refresh, independent of statistical downloads
npm run updates:check   # validate the saved immigration feed
npm run jobs:refresh     # discover listings and verify them against employer boards
npm run jobs:check       # validate the committed jobs snapshot offline
npm run study:refresh    # rebuild Study and its publisher checks using the saved Census slice
npm run study:refresh:census # also rebuild the national occupation slice from the 2021 archive
npm run study:check      # validate the published Study files and their shared-data links offline
npm run study:check -- --sources # compare Study with the original files in data/raw/
npm run services:refresh # daily/manual Awesome Canada catalogue check
npm run services:check   # validate catalogue, audit history and full MIT notice
npm run lmia:refresh     # weekly/manual official LMIA metadata and changed-file check
npm run lmia:check       # validate periods, resource provenance, partitions and counts
npm run lmia:docs:check  # compare current documentation summaries with committed LMIA metadata
npm run lmia:docs:update # regenerate those summaries after a validated LMIA refresh
npm run neighbourhoods:refresh # manual, staged refresh of published neighbourhood cities
npm run neighbourhoods:check   # validate neighbourhood sources and values
```

**Freshness.** Publisher checks distinguish `current`, `newer_available`,
`static`, `unknown` and `manual_update_required`. An inaccessible or changed
source cannot be reported as current. `data/processed/freshness.json` and
`public/data/freshness-checks.json` record check results independently from
observation periods, publisher release dates and actual retrieval times.
The Sources page shows both snapshot dates and publisher/check failures.
`data:freshness` exits 2 for failed checks; `--strict` also exits 1 when a newer
edition is available. Manual-only sources are explicitly labelled.

**Weekly statistics.** `.github/workflows/refresh-data.yml` runs Mondays at
10:23 UTC and on manual dispatch. It stages population, housing, work,
immigration, regulation and Study outputs with `NORTHWARD_REFRESH=1`, validates the complete result,
then promotes it as one app generation. Census/boundaries/climate are fixed
references; use `--full-geo` for their expensive refresh. For a scoped update:
`NORTHWARD_REFRESH=1 npm run data:refresh -- --domains geo`.

Source downloads have per-URL locks and checksums. A forced download is reused
within one refresh run. Derived CSV caches are invalidated when source bytes or
the transformation version changes. Wage editions come from the official
catalog; CMHC workbook candidates come from the official download page. A
source that cannot be discovered requires manual attention, not a guessed URL.

Failures retain the last valid statistics and write a separate
`public/data/refresh-status.json` report. Staged output is never published after
a failed domain or validation step. Promotion uses Linux atomic directory
exchange, with rollback if the app swap fails. The GitHub Pages deployment uses
a complete built artifact. Both scheduled jobs share a concurrency group and
pass the exact post-refresh commit to the existing Pages workflow.

**Immigration publications.** `.github/workflows/refresh-ircc-updates.yml` checks three
federal sources and four provincial sources at minute 17 every six hours UTC. Each
source has its own status and retained history in `updates.json`. See the
[ingestion documentation](pipeline/updates/README.md) for coverage, source formats
and local checks.

**Recovery.** Inspect Sources → publisher checks, the refresh status JSON and
the failed Actions log. Correct access, a parser or an edition mapping, run the
focused checks below, and rerun the relevant workflow. Do not erase the old
snapshot or change retrieval timestamps to hide failure. Missing ignored raw
files cause strict `--sources` verification to fail explicitly; the default
snapshot check reports those integration checks as skipped.

**Independent directories.** Services checks run daily at 07:43 UTC and LMIA
metadata checks run Wednesdays at 08:47 UTC, each with an Actions manual trigger.
Their workflows share `northward-data-publication` with the existing refreshes
and deploy the exact validated commit. Services commits only its own directory;
LMIA commits its directory and the generated summaries in `README.md` and
`docs/LMIA.md`. Both statistical publication paths preserve these feeds and their histories under
the shared publication lock. A successful check of one feed never updates
another feed's content date. See [Services](docs/SERVICES.md), [LMIA](docs/LMIA.md)
and [third-party notices](THIRD_PARTY_NOTICES.md).

**Immigration links.** `/immigration` opens Programs. Legacy `/express-entry`
and `/updates` links redirect to the corresponding Immigration child route,
preserving query parameters and hashes. Calculator answers remain component
state only and clear on leaving or reloading the page.

```bash
npm run check:model
npm run data:check
python3 -I pipeline/test_pipeline.py
python3 -I pipeline/tests/test_wage_editions.py
python3 -I pipeline/tests/test_freshness.py
python3 -I pipeline/immigration/test_periods.py
python3 -I -m unittest discover -s pipeline/study -p 'test_*.py'
npm run updates:check
python3 -I -m unittest discover -s pipeline/updates -p 'test_*.py'
npm run services:check
python3 -I pipeline/services/test_services.py
npm run lmia:check
npm run lmia:docs:check
python3 -I pipeline/lmia/test_lmia.py
npm run check:directories
python3 -I pipeline/tests/test_standalone_publication.py
npm run build
```

These self-contained checks run on pull requests in `validate.yml`; live source
downloads are kept out of PR validation. See `docs/DATA_CONTRACT.md` and each
pipeline directory's README for field meanings and coverage limitations.
The CRS checks are included in `check:model`. See
[CRS calculation and verification](docs/CRS_CALCULATOR.md) for the rules version,
source provenance and the two disclosed IRCC calculator discrepancies.

### Core sources in the 2026-12-12 snapshot

See the [platform audit](docs/PLATFORM_AUDIT.md) for source checks, corrections,
coverage by place and remaining gaps. Release and observation dates vary by series.

* **Statistics Canada** (Web Data Service full-table CSVs): asking and paid rents
  46-10-0092-01 (to 2026-Q2); CPI 18-10-0004-01 (to 2026-10); MBM thresholds
  11-10-0066-01 (2025, 2023 base) and 11-10-0104-01; LFS by CMA 14-10-0459-01
  (3-month moving average, seasonally adjusted, to 2026-11), territories
  14-10-0292-01, economic regions 14-10-0462-01; immigrant income 43-10-0030-01
  and retention 43-10-0022-01 (tax years to 2023, 2023 constant dollars);
  area and municipality estimates 17-10-0148-01 and 17-10-0155-01, 2021 Census tables 98-10-0002/-0003/-0005/
  -0030/-0038/-0175/-0227/-0308/-0457; NOC 2021 V1.0; 2021 cartographic boundary
  files via geo.statcan.gc.ca.
* **CMHC** Rental Market Survey, October 2026 (average rent by bedroom type,
  vacancy).
* **ESDC Job Bank** wages, 2026 edition (released 2026-11-18), by NOC and
  economic region; verified Job Bank search URLs.
* **IRCC** permanent residents by province/territory and CMA of intended
  destination, Jan 2015 – Sep 2026 (open.canada.ca); program pages on canada.ca.
* **ECCC** Canadian Climate Normals 1991–2020 (station pages), one reference
  station per place.
* **Provincial and community program pages** (BC, AB, SK, MB, ON, QC, NB, NS,
  NL, NT and RCIP/FCIP community pages) — see the directory's links.

### Coverage

The [expansion log](docs/IMPLEMENTATION_PROGRESS.md) tracks checks and limitations.
The 143 profiles include 112 additional municipalities. The municipal population
layer and historical housing comparison use 2021 Census boundaries. Across the
additions, [rental surveys](pipeline/housing/README.md) supply average rents for
70 areas and vacancy rates for 64. Twelve metropolitan areas also have
experimental asking rents. Only matching room or apartment listings can seed
a budget. The CMA values stay outside local rankings.

The 31 core profiles cover 24 whole CMAs, the Ontario and Quebec parts of Ottawa–Gatineau,
four census agglomerations (Charlottetown, Brandon, Whitehorse and Yellowknife)
and the city of Iqaluit. StatCan asking rents cover the 24 whole CMAs and both
parts, with some unit types missing. The core CMHC import covers 28 centres and
omits Brandon, Whitehorse and Iqaluit. LFS values for Charlottetown, Brandon and
the territories come from larger regions. Some stations lack snowfall normals.
Iqaluit has a municipal estimate and a Census count, with gaps for other Census measures.

## Key rules the product follows

* Statistics are shown for the geography they were measured for: Toronto-CMA
  values are never presented as Mississauga or Brampton values; economic-region
  wages and provincial values are labelled.
* Missing stays missing (with a reason); only comparable observations are ranked.
* Wages are gross wages of employed workers (Job Bank), not advertised pay and not
  take-home; the 37.5 h/week conversion is shown wherever used.
* CPI is used for price change, never as a price-level ranking; MBM is a labelled
  basket benchmark, and its shelter component is excluded from budgets.
* Immigration statistics are historical context, not eligibility or success predictions.

## Limitations (v1)

* The Jobs directory refreshes its tracked collections and employer sources
  every six hours. A successful check removes closed postings. During an outage,
  retained listings show their earlier verification dates. Each source covers
  the locations and occupations published on its own board. Job Bank searches
  open on Job Bank.
* [Payroll estimates](docs/PAYROLL.md) cover 2026 and 2027 annual salaries in all ten provinces and three territories. Enter net income manually for other cases.
* Asking rents are StatCan's experimental listing-based series; CMHC covers
  purpose-built rentals only; census commuting reflects May 2021 conditions.
* Some program pages could not be read (bot checks / JavaScript-rendered pages);
  those records are minimal and marked in `pipeline/immigration/README.md`.
* Climate values are station proxies (station, distance and normals code shown).

## Layout

```
src/            React app (pages, components, charts, model, adapters, data loaders)
src/types/contract.ts   shared data contract
src/model/      budget and pay arithmetic (pure functions)
pipeline/       Python ingestion per domain + build/check scripts
data/processed/ contract-shaped outputs per domain (committed)
public/data/    app snapshot (generated by npm run data:build)
docs/           data contract, workstream briefs
```
