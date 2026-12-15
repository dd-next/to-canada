# Implementation progress

## Personal Relocation Planner · December 15, 2026

The release starts at [f0b5b51](https://github.com/dd-next/to-canada/commit/f0b5b513b5703c6edd13d9ac137926bb57975fa1). Each workstream had a separate branch and an independent review before merging into `personal-relocation-planner`. The integration connects navigation, the shared household and income model, source checks, plan storage and the static route generator. Compare the [published revision](https://dd-next.github.io/to-canada/revision.txt) with main after [Pages deployment](https://github.com/dd-next/to-canada/actions/workflows/deploy-pages.yml), including any subsequent automatic data refresh.

| Area and methods | PR, validation and tip | Scope and review |
|---|---|---|
| [Immigration Explorer](IMMIGRATION_EXPLORER.md) | [#86](https://github.com/dd-next/to-canada/pull/86) · [checks](https://github.com/dd-next/to-canada/actions/runs/49514965530) · `ca7e41a` | Six federal checks, 25 PNP records, CRS scenarios, funds and 1,968 employer entries across four areas. The July 2025 settlement tables were still current on the review date. |
| [First-year budget](FIRST_YEAR.md) | [#88](https://github.com/dd-next/to-canada/pull/88) · [checks](https://github.com/dd-next/to-canada/actions/runs/49515769087) · `83528b3` | Individual payroll, staggered start months, rent and pay changes, and a 12-month ledger. Independent checks covered 3,744 combinations of two start months, tax years and jurisdictions. |
| [Career Explorer](CAREER_EXPLORER.md) | [#84](https://github.com/dd-next/to-canada/pull/84) · [checks](https://github.com/dd-next/to-canada/actions/runs/49514931002) · `7afcce8` | Two occupations and two offers, licensing steps and overseas evidence. The five quarterly vacancy releases contain 8,878 published observations. |
| [Family & Children](FAMILY.md) | [#87](https://github.com/dd-next/to-canada/pull/87) · [checks](https://github.com/dd-next/to-canada/actions/runs/49515066321) · `ff21816` | Age-specific care, CCB scenarios, provincial support and health coverage. The independent check reproduced 1,383 public school points and 59 BC districts. |
| [Neighbourhoods](neighbourhoods/tracts.md) | [#89](https://github.com/dd-next/to-canada/pull/89) · [checks](https://github.com/dd-next/to-canada/actions/runs/49516772141) · `7475203` | 12 new cities. The review reproduced 1,356 tract populations and 13,560 access values. All 2,706 areas on 21 maps have a static entry point. |
| [My Canada Plan](MY_CANADA_PLAN.md) | [#90](https://github.com/dd-next/to-canada/pull/90) · [checks](https://github.com/dd-next/to-canada/actions/runs/49516809770) · `84ad7db` | Saved scenarios, dated tasks, local services and PDF printing. Independent tests isolated two plans, verified cash-flow totals and removed saved copies. |
| [Source monitoring](SOURCE_REFRESH.md) | [#85](https://github.com/dd-next/to-canada/pull/85) · [checks](https://github.com/dd-next/to-canada/actions/runs/49514949267) · `3db29cc` | Last-good retention, reviewed PEI imports, program checks, indicator history and post-deployment browser checks. Integration adds the four IRCC funds pages. |

### Integration checks

- The [browser regression](../scripts/check-planner-browser.py) follows two adults and one child with $25,000 in savings. The examples use an IT project manager (21222) and an early childhood educator (42202), $82,000 and $45,000 gross annual pay starting in months 2 and 4, a one-bedroom listing benchmark, $326.25 in monthly child care, $2,100 in travel costs and a local deposit reserve. The candidate enters CLB 8. The $23,360 federal skilled worker proof-of-funds figure is a separate requirement.
- At 2026 payroll rates the Calgary example gives $8,247.40 in full monthly take-home pay and $4,583.23 in monthly costs. Toronto gives $8,184.01 and $5,020.68. The Calgary example needs $8,233.23 on arrival and ends with $50,916.50. At the 2027 rates, which include proposed changes, Calgary ends with $51,287.98. These figures describe the release snapshot and leave blank optional costs out.
- The test compares both offers in Compare and in two saved plans. It follows the Calgary amounts through Find My City, Budget, the reloaded plan and its A4 PDF, checks the saved checklist and deletes both copies. It also verifies that ordinary links omit private amounts and turning off explicit sharing preserves a different city's rent and inactive study expenses. The independent review caught and confirmed the fix for that last case.
- Local checks include 150 data assertions, 507 Python tests including the source monitor, 27 scenario groups, the planner suites, type checks and a project-path build. Chromium checked the planner, community routes, source directory and rental budgets at 320, 390, 768 and 1440 px. CI repeats the family scenario at 390 and 1440 px.
- The initial program monitor covers 105 references. Of those, 83 were readable and 22 unavailable. The 13 PEI EOI rounds retain their December 8 successful check because the official page still requires browser verification. [Recovery and limitations](SOURCE_REFRESH.md) include the manual import procedure.

## Rental budget coverage · December 12, 2026

[PR #78](https://github.com/dd-next/to-canada/pull/78) on `rental-survey-budget-coverage` follows [#77](https://github.com/dd-next/to-canada/pull/77) at `93f862b`. See the [implementation](https://github.com/dd-next/to-canada/commit/52b03ef4d847700e9b9524b19bedd077d9105069), [PR checks](https://github.com/dd-next/to-canada/pull/78/checks), [Pages runs](https://github.com/dd-next/to-canada/actions/workflows/deploy-pages.yml) and [deployed revision](https://dd-next.github.io/to-canada/revision.txt). After a scheduled update, compare the deployed revision to the current main branch.

The original default comparison covered 36 one-bedroom budgets. CMHC prices were visible in profiles, with no option to compare complete budgets across the survey areas. The [separate survey scenario](CITY_PLANNING.md#choose-a-rent-benchmark) now covers 95 one-bedroom budgets with no manual edits. Listings still cover 36. The two counts overlap. Monthly costs, the selected benchmark, keyboard controls and private edits work across Find My City, Budget and Compare. The Census mode still covers 143 municipalities.

- Rebuilt the housing pipeline and checked 437 values and quality codes against the ten provincial workbooks, including Brandon CA. Only five core observations changed. The combined catalogue rose from 6,081 to 6,393 numeric observations across the same 143 places, 112 metrics and 376 sources. It contains 6,867 rows including gaps. The [pipeline notes](../pipeline/housing/README.md#cmhc-budget-choice) cover regeneration.
- Ran the validation workflow locally, including 474 Python tests and 12 source-monitor tests, 25 scenario groups, TypeScript and the production build. The entry file measured 168.94 kB gzip. The [browser checks](../scripts/check-rental-budgets.py) cover room exclusions, suppressed figures, caution flags, swaps, manual overrides, selected geography, sharing and cross-page totals. These and the 28 community routes passed at 320, 390, 768 and 1,440 px.
- The first coverage test counted five original profiles as supplemental because they also carried the extended tier. It now uses membership in the base place index. The survey import rejects duplicate centre rows, unrecognized flags and changed periods. The build retains the existing fallback for unavailable source releases.
- Next, verify new advertised-rent areas, unresolved basket classes, territorial releases and any publication covering both parts of Campbellton. Keep room prices, housing stock, turnover and current listings separate.

## Community data release · December 12, 2026

The new baseline is [#68](https://github.com/dd-next/to-canada/pull/68) at `40c3aab2057b1149f2c041b854f8ce43b9724fdc`. No open pull requests at kickoff. Counted 31 original profiles and 112 additional municipalities with 143 distinct principal CSDs, 1,350 neighbourhoods in nine cities, 92 core metrics, 2,755 observations, 641 job listings from 26 employers, 459 Express Entry rounds and 234 source records. The registry identified 68 automated release checks, 15 fixed editions and 151 manual entries. The previous manual report listed 41 unreachable items.

Each implementation has a separate branch, worktree, author checks and independent review. The integration branch is `community-data-release`. A check on an individual PR covers that branch against the common #68 baseline. The release check covers the combined tree, generated files and shared application paths. The publication record below applies to every row.

| Stage and branch | Reviewed tip | PR and validation | Review evidence |
|---|---|---|---|
| 1 · `household-affordability` | `21fb73775a66418b84449361638bdeef60601b23` | [#69](https://github.com/dd-next/to-canada/pull/69) · [passed](https://github.com/dd-next/to-canada/actions/runs/48965987009) | Verified 2,860 Census Profile values and 2,002 cells including flags. Recomputed the 138-place sample and checked the two leading estimates. Four Python tests, model checks and seven browser routes passed. |
| 2 · `regional-crime-severity` | `4c80800ba8183314e78680928434ff05e89735b9` | [#70](https://github.com/dd-next/to-canada/pull/70) · [passed](https://github.com/dd-next/to-canada/actions/runs/48966874105) | Verified 3,315 index values, 558 changes and 33 gaps. After review the author constrained map shapes to matching Census boundaries. Independent keyboard zoom and label checks at four widths confirmed the fix. |
| 3 · `study-campus-expansion` | `9ed3b66feeb90bd19019d859e110484530a56c3f` | [#73](https://github.com/dd-next/to-canada/pull/73) · [passed](https://github.com/dd-next/to-canada/actions/runs/48967527477) | Recounted all IRCC rows, checked 16,874 rolling intervals, 1,677 provincial months, eight rules and 225,351 Census cells. Passed 66 tests and seven browser flows. Rechecked charts and CSV geography for three territories and BC after correction. |
| 4 · `study-permit-allocations` | `70cf3060794a156ff36116146fe0d77dbc31aedc` | [#75](https://github.com/dd-next/to-canada/pull/75) · [passed](https://github.com/dd-next/to-canada/actions/runs/48967760157) | Verified 13 official sources live, the 2025 cohort split, 52 allocations, 39 targets and separate national outcomes. Rechecked applicant category wording, all four browser widths and the narrow Newfoundland and Labrador selector. 68 Study tests passed. |
| 5 · `professional-licensing` | `a0e5d4418e9c10d96d082c9861b1c32f450f89bf` | [#74](https://github.com/dd-next/to-canada/pull/74) · [passed](https://github.com/dd-next/to-canada/actions/runs/48966757545) | Reconciled codes with the NOC file, checked 103 new source archives and sampled regulators, fees, exams and title rules. Sixteen licensing tests, job badges and seven browser flows passed. This was a data review, with no legal opinion on individual eligibility. |
| 6 · `regional-healthcare` | `c74c0f4916705b71b9a1f56633753016e508f0c1` | [#71](https://github.com/dd-next/to-canada/pull/71) · [passed](https://github.com/dd-next/to-canada/actions/runs/48966074007) | Reconciled 143 geography links, 124 CIHI estimates and intervals, 48 wait and 79 supply rows, historic percentages and 430 hospital records. Python, model and eight browser routes passed. |
| 7 · `source-refresh-reliability` | `6133e6a3ea01ee3e51b38c4ea9e550a5c1c87fe4` | [#72](https://github.com/dd-next/to-canada/pull/72) · [passed](https://github.com/dd-next/to-canada/actions/runs/48968730927) | Verified original registry statuses, 99 Halifax tracts, transit feeds, failure retention, all 26 employer boards and blocked PEI content. Rechecked source geography, workflow failure handling and the NOC CSV, including seven malformed copies and 12 monitor tests. Final registry counts appear below. |

See the [current roadmap](EXPANSION_ROADMAP.md) for changes, coverage, source methods, exclusions and next checks. Each implementation was tested at 320, 390, 768 and 1,440 px, with TypeScript and a production build.

### Publication and production verification

**All seven stages shipped together.** GitHub recorded each of the seven pull requests above as merged into `community-data-release`. [Release #76](https://github.com/dd-next/to-canada/pull/76) passed [final CI](https://github.com/dd-next/to-canada/actions/runs/48969543459) at `4b4302698335cb8a1260dfc84a0b6e7a09ba229c`. The independently reviewed tree was merged into main as [4d0d74b](https://github.com/dd-next/to-canada/commit/4d0d74b33b2c26436a45741a89c3e675c22357d4). The existing [GitHub Pages deployment](https://github.com/dd-next/to-canada/actions/runs/48969716673) succeeded on December 12, 2026.

The automatic feed update [df137c9](https://github.com/dd-next/to-canada/commit/df137c9d0aedaab0a85106c6104ac072d67c4300) then changed only `public/data/updates.json`. The [refresh and validation](https://github.com/dd-next/to-canada/actions/runs/48969716683/job/150617513563) and [Pages publication](https://github.com/dd-next/to-canada/actions/runs/48969716683/job/150617960313) succeeded. The workflow ended with a [source failure notification](https://github.com/dd-next/to-canada/actions/runs/48969716683/job/150618027158). Six of seven official feeds responded. Prince Edward Island required browser verification on the Expression of Interest draw table. All 13 previous entries remain, with the last successful check at 17:27 UTC on December 8. No new draw result can be inferred. Check the official notice before relying on recent invitations.

- Verified the published revision and JavaScript entry module against both main revisions above. Compared 17 served data files byte for byte with their matching Git versions on each publication. Both comparisons passed. Files included the manifest, sources, release and citation checks, vacancies, licensing, jobs, updates, places, metrics, observations and five Study datasets.
- Chromium completed 112 route visits on the [live site](https://dd-next.github.io/to-canada/), 28 per width, plus dedicated registry checks for 376 sources. No failed application responses, console exceptions or document overflow were observed. Verified the PEI warning separately at 320 and 1,440 px, including the actual failed attempt time. The tests checked application routes and internal link targets. Access to third-party citations is reported separately.
- Coverage limits remain as listed in the roadmap. A successful deployment does not resolve unavailable official records, missing requirements or incompatible geographies. For future work fetch main and compare it to [the deployed revision](https://dd-next.github.io/to-canada/revision.txt) before changing the snapshot.

### Combined application

The count in the heading of Sources includes the municipal and regional layers. The original snapshot in the first paragraph counts only the generated core. Running the same application-level count on #68 and on the integrated build gives the following comparison.

| Measure | #68 | Community release |
|---|---:|---:|
| Unique principal municipalities | 143 | 143 |
| Metrics including runtime supplements | 93 | 112 |
| Observation rows including missing values | 2,982 | 6,512 |
| Numeric observations | 2,780 | 6,081 |
| Source records in Sources and Methods | 234 | 376 |
| Places ranked for the default one-bedroom budget | 26 | 36 |
| Regional baskets linked to places | 31 | 99 |
| Municipalities comparable by Census renter burden | 0 | 143 |
| Study profiles | 31 | 143 |
| Mapped DLI numbers | 868 | 958 |
| Profiles with a linked permit series | 31 | 117 |
| NOCs with all 13 licensing jurisdictions | 15 | 36 |
| Open jobs at the checked snapshot | 641 | 632 |

The integrated vacancy survey now covers 55 economic regions and 120 places. It preserves previous data cells, labels provincial and occupation group fallbacks and withholds single-region values for 23 places in pooled areas.

The [planning methods](CITY_PLANNING.md) explain the additional 68 regional baskets, municipal commuting measure and economic regions. The reviewer checked 286 Census inputs, including 21 published zeroes, 112 CSD assignments in 50 economic regions and 140 cells across 20 basket regions. On the Census list, a minimum 80% regional provider share returns 84 places. Requiring a policing CMA index at or below the national index returns 21. Applying both returns 13. Requiring only a listed PGWP campus returns 112. No area filter changes the score. Back navigation restores the comparison method and filters. Household amounts stay out of ordinary navigation links.

### Combined validation

- Rebuilt the generated files from the merged processed inputs. The 340 central sources and 36 supplemental records have unique IDs and corresponding checks. See [refresh evidence](SOURCE_REFRESH.md) for the split and retained failures.
- Ran the application and data checks in [validate.yml](../.github/workflows/validate.yml), the regional health and merged catalogue checks, TypeScript and a production build under `/to-canada/`. The unittest runs reported 472 tests plus 12 source monitor tests. The regulatory badge check covered 142 badges on 632 listings. The initial JavaScript file shrank from 180.79 to 168.19 kB gzipped after separating map code. Direct map visits request the map concurrently. The size excludes route chunks and downloaded data.
- [Chromium regression](../scripts/check-community-browser.py) covered 28 direct routes per width, keyboard and mobile navigation, six map layers, Toronto, Nanaimo, Pond Inlet and Gatineau, two Finder modes, area exclusions, Compare, Budget, jobs and nursing, Study, Immigration, both new Insights and Sources. Verified internal route targets against the production output. All four widths passed without document overflow, clipped visible text in the tested elements, duplicate IDs, console errors or failed application responses. [Source search and focus checks](../scripts/check-sources-browser.py) passed at all four widths.
- The independent reviewer also opened all 143 profiles at 320 px and verified one copy of each new section and the correct jurisdiction on every allocation link. A simulated failed municipal Study request exposed the error, retained 30 verified original matches and restored all 143 places after the filter was cleared.
- Corrections include boundary-specific shading, territorial chart and CSV labelling, the Toronto search alias description, claim scope in the cap study, narrow selectors and headers, source geography, a duplicate Study import and the protection against lost hospital or child care coverage. The independent reviewer rechecked the corrections in their scope.

### Reproducing the release

Install the locked Node dependencies with `npm ci --ignore-scripts` and use Python 3.12 with `pipeline/requirements.txt` and `pipeline/source_watch/requirements.txt`. Follow the validation workflow. For the browser checks, install Playwright with Chromium, run `BASE_PATH=/to-canada/ npm run build` and serve the build with `BASE_PATH=/to-canada/ npm run preview`. From the repository root, run `python3 scripts/check-community-browser.py http://localhost:4173/to-canada`. Set `CHROMIUM_PATH` for a system browser. Replace the base with the [published site](https://dd-next.github.io/to-canada/) for production checks. The numerical assertions refer to this release and should be reviewed against official data after a new edition.

[Pages](../.github/workflows/deploy-pages.yml) now records the actual checked-out commit in [revision.txt](https://dd-next.github.io/to-canada/revision.txt). Compare it to the main branch after both ordinary deployments and automatic feed updates. The latest publication can be a scheduled data commit following a release.

## Previous releases

Resume by fetching main, checking open and merged PRs and their head SHAs and CI, then reconciling this log with the [roadmap](EXPANSION_ROADMAP.md). Entries describe the named branches until merged.

**Previous release.** [GitHub Pages](https://dd-next.github.io/to-canada/) published #33–60. The [release notes below](#publication-and-follow-up) supersede the earlier pre-merge status entries.

## 2026-12-12 · Baseline

- Verified [PR #32](https://github.com/dd-next/to-canada/pull/32) merged at b7c96d2. No open PRs at kickoff. The initial local checkout was behind main.
- [Audit](PLATFORM_AUDIT.md) reports 31 places, 92 indicators, 2,589 numeric values and 175 manual checks among 223 sources. These are audit counts, not a new refresh.
- Branch `expansion-roadmap`. Documentation only. Validation by diff review and comparison to the audit. No merge or deployment.
- Active worktrees from b7c96d2: `census-municipalities`, `household-expenses`, `verified-job-coverage`. Each needs review, tests and CI. Remaining stages are open.
- First geography batch: Nanaimo, Tofino, Ucluelet, Courtenay, Campbell River, Squamish, Whistler, Kamloops, Banff, Canmore, Red Deer and Lethbridge. Next verify StatCan identifiers and integrate municipal profiles without inheriting metropolitan statistics.

## 2026-12-12 · Reviewed changes

- [#33](https://github.com/dd-next/to-canada/pull/33), `expansion-roadmap`: initial documentation check passed. Update this log after each block, keeping open changes separate from main.
- [#34](https://github.com/dd-next/to-canada/pull/34), `household-expenses` 338c02a: CI passed. Rent or ownership and benchmark or itemized transport are exclusive. Users enter ownership payments and closing costs. Other fields cover healthcare, children and moving. Break-even is take-home income. Ownership inputs are shared across places. Existing StatCan MBM and rental inputs retain their own scope. Model, build and Chromium 390/1440 passed. Fixed three review findings on zero spending, required fields and preserving inactive inputs. Next verify payroll from CRA and Revenu Québec on `provincial-payroll`.
- [#35](https://github.com/dd-next/to-canada/pull/35), `municipal-profiles` a56845e: CI requested. 112 new profiles plus 31 existing, including all 12 priority municipalities and all 13 jurisdictions. The data worktree `census-municipalities` 52533dd was incorporated here. Independent review verified all 143 principal CSD counts against [StatCan 98-10-0002-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810000201). The new map and comparison layer use the 2021 Census. Supplemental markers represent points inside boundaries, not downtown locations. Corrected marker scaling, region framing, cross-page links and incomplete regeneration. Four municipal tests, model tests, build and Chromium 390/1440 passed. Raw downloads for unrelated full refresh checks are unavailable locally. Next fill gaps in local prices, wages and services. Do not infer metropolitan data from aliases.
- Active work: additional jobs feeds, health access, immigration geography, neighbourhood comparison and city matching. No merge or deployment.

## 2026-12-12 · Jobs, health and integration

- [#35](https://github.com/dd-next/to-canada/pull/35) CI passed. A detached test checkout with the changes from #34 and #35 passed the model checks, production build and both sets of Chromium scenarios at 390 and 1440 pixels. No branch was merged.
- [#36](https://github.com/dd-next/to-canada/pull/36), `verified-job-coverage` 9f11eb8: CI passed. KOHO, Wealthsimple and Cohere provided 94 records, five matched other boards. After expiry and recruitment-pool filtering the snapshot contains 641 postings from 26 sources. 603 verified December 12. The remaining 38 retain December 9 checks because Canopy Growth failed. 99 include CAD pay, 28 have evidence of overseas applications, 21 have both, 35 give deadlines. Eight possible repeat pairs remain distinct. See [feed methods](https://github.com/dd-next/to-canada/blob/9f11eb8/pipeline/jobs/README.md) on the branch. Review excluded conflicting US and performance pay. 77 Python tests, Jobs and regulation checks, production build and Chromium 375/1440 passed. Next extend NOC licensing and improve geographic matching. LMIA history remains separate.
- [#37](https://github.com/dd-next/to-canada/pull/37), `daily-life-access` 0c4111a: CI passed. [StatCan 13-10-0962-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1310096201) covers ten provinces in 2024. [CIHI](https://www.cihi.ca/en/wait-times-for-priority-procedures-in-canada) covers seven for CT and MRI in April–September 2025. Neither supplies local or territorial results. Independent review matched 90 survey entries and 40 scan entries including gaps. Added both citations to profile sources. Three offline tests, production build and Chromium 320–1300 passed. Next integrate with supplementary profiles, then expand service, transit and environment measures.

## 2026-12-12 · Additional reviewed blocks

All PRs below are open. The parent indicates the branch that supplies prerequisites or the latest generated registry. Each branch is independently reviewable against its parent. No merge or deployment. GitHub validation passed through #46. A detached local checkout with patches through #46 passed model tests and the production build.

| PR and branch | Parent | Evidence and decisions | Checks, limits and next work |
|---|---|---|---|
| [#38](https://github.com/dd-next/to-canada/pull/38) `provincial-payroll` 96fa9f7 | #34 | CRA T4127 edition 124 and Revenu Québec TP-1015.F-V, 2026 and 2027. Ten provinces and Yukon, each earner separately. Single-earner gross target. | Published worksheets, model, build and Chromium 360/390/1366. Review corrected draft inputs and bracket thresholds. Annual averages exclude nonstandard claims. Verify individual pay periods against live PDOC and WebRAS if accessible. See #45 for NT and NU. |
| [#39](https://github.com/dd-next/to-canada/pull/39) `pilot-eligibility` 5a9a782 | #35 | 20 IRCC community maps, five local intake closures, graduate exemptions, language requirements and January 2027 RCIP transition. AIP employer lists verified only for NS. | Five Python tests, seven directory checks, 111 data checks, build, Chromium 360/1280. Local and federal intake are independent. Recheck transition, blocked employer pages and PNP. |
| [#40](https://github.com/dd-next/to-canada/pull/40) `neighbourhood-comparison` b72b59b | main | Within-city comparison in eight cities using existing municipal boundaries, periods, quality flags and sources. | Data checks, build and Chromium 375/1366 across eight cities. Review corrected source disclosure links. Add cities and newer matching vintages. |
| [#41](https://github.com/dd-next/to-canada/pull/41) `find-my-city` 3197caa | #35 | Family budget, regional Job Bank outlook, census transit share and climate normals. Default ranking covers 26 of 31. Five missing rents and 112 census-only profiles excluded. Fixed weights keep missing observations at zero. | Review verified 15,593 occupation/place lookups and 82,944 missing-value cases. Model tests, build, Chromium 375/1366 and combined ownership tests passed. Expand only with comparable indicators. |
| [#42](https://github.com/dd-next/to-canada/pull/42) `municipal-editions` 1cdd15e | #39 | Socrata, ArcGIS, CKAN and Vancouver metadata for 35 datasets in seven cities. 17 matched and 18 had newer editions. 140 manual entries remain before new licensing additions. | 12 freshness tests, nine pipeline checks and 111 data checks. Review verified live responses after two 503 retries. Retained dated source data. Review and import newer releases individually. |
| [#43](https://github.com/dd-next/to-canada/pull/43) `municipal-job-search` dfc8e51 | #35 | Match each extra municipality and province in the same employer location segment. Broad remote postings stay outside local matches. | Jobs checks, build and Chromium 375/1440. Whistler profile opened one local match. Extend only to verified aliases. |
| [#44](https://github.com/dd-next/to-canada/pull/44) `mobile-budget-accessibility` 8110821 | #38 | Fix household and transport overflow, keyboard scrolling and results focus. | Playwright checks at 320, 390, 900 and 1440. Independent sweep of 27 widths. Repeat after layout changes. |
| [#45](https://github.com/dd-next/to-canada/pull/45) `northern-payroll` a474a73 | #38 | CRA and territorial government payroll guidance complete 13 jurisdictions. Assumes the 2% local employee levy continues in both years. | Model, build, salary inversion checks and Chromium for Yellowknife and Iqaluit. Northern deductions and cross-border work require manual income. Verify proposed rates when finalized. |
| [#46](https://github.com/dd-next/to-canada/pull/46) `provincial-trade-licensing` 7e56fb2 | #42 | SkilledTradesBC and Alberta Tradesecrets. 21 entries and eight sources added. 217 records total covering 32 NOC groups. | 12 regulation tests, freshness, badges, 111 data checks, build and Chromium 375/1366. Review clarified authorization limits. BC international timelines unverified. Extend other provinces. |
| [#47](https://github.com/dd-next/to-canada/pull/47) `winnipeg-housing` 0b8dbd4 | #46 | Winnipeg City API, 381 additional housing observations for 194 areas. 237 directory links for 2021, 191 matching names, no verified 2021 polygon crosswalk. Retain 2016 data. | 19 tests, 113 layers, 111 published checks. Review confirmed 776 source values. Seven missing shelter denominators. CI passed. Next seek matching boundaries. |

Active worktrees cover transit, environmental conditions, family services, an additional neighbourhood city and provincial immigration. Check actual branch heads before continuing. Dated official evidence and per-source exceptions live with each implementation.

## 2026-12-12 · Municipal profiles and integration

GitHub validation passed through #54, including the updated #40. The combined local production build passed 114 published-data checks, 124 neighbourhood layer checks and the model suite. Chromium verified nine cities at 375/1366, twelve family profiles at 390/1440 and keyboard occupation selection at 320/390/1440. Independent review confirmed the Ottawa and island profile integrations.

| PR and branch | Parent | Evidence and decisions | Checks, limits and next work |
|---|---|---|---|
| [#48](https://github.com/dd-next/to-canada/pull/48) `island-bus-connections` d27a3e1 | #43 | 186 BC Transit departures, five stop pairs on Dec 16/19/20, two BC Ferries corridors. | Recomputed from four GTFS archives. Two tests, build, Chromium 320/390/1440. Verify return trips and sailing times separately. |
| [#49](https://github.com/dd-next/to-canada/pull/49) `municipal-climate` 2a08a24 | #48 | ECCC 1991–2020 January/July station normals for 25 places, 16 local AQHI links and provincial wildfire reports for all 38 BC and Alberta additions. | Offline checks, official pages and Chromium 360/1440. Stations can be outside the community. No parcel-level fire risk inferred. |
| [#50](https://github.com/dd-next/to-canada/pull/50) `narrow-profile-controls` 23183ad | main | Long occupation labels caused horizontal overflow at 320px. | Build and nine Chromium cases including keyboard selection. Run the Playwright script with an installed browser. |
| [#51](https://github.com/dd-next/to-canada/pull/51) `provincial-immigration-status` 36e3987 | #47 | Verified four Alberta draws, two BC invitation groups, 459 IRCC rounds and settlement eligibility. | 44 tests, model, published checks and Chromium 375/1440. Prior dates retained elsewhere. Verify other provincial streams separately. |
| [#52](https://github.com/dd-next/to-canada/pull/52) `municipal-family-services` 515f8cb | #49 | Twelve school totals, eight BC licensed-care counts, ten hospital matches. BC OpenMaps, Alberta Education and 2022 AHS listings. | Review confirmed counts and 24 responsive profile checks passed. Care examples only in Alberta. No hospital listing in Whistler or Ucluelet does not establish absence. |
| [#53](https://github.com/dd-next/to-canada/pull/53) `ottawa-study-areas` 5925197 | #51 | Ottawa Neighbourhood Study IDs join 116 polygons with 1,191 values over 11 measures. 2021 Census. Separate boundary vintage unspecified. | 69 tests, independent check of 1,276 cells, terms on all six empty profiles. 11 missing tenant cost figures. #40 updated at 04000d9 to keep links and credits separate. Nine cities now cover 1,350 areas. |
| [#54](https://github.com/dd-next/to-canada/pull/54) `community-safety` 6aac7e4 | #49 | StatCan 35-10-0063-01 and 35-10-0190-01, 68 Crime Severity Index values for 34 police services, 2024–2025. | Online comparison, production build and 38 profiles at 375/1440. No separate municipal series for Tofino, Ucluelet, Golden or Jasper. Police and CSD boundaries differ. |
| [#55](https://github.com/dd-next/to-canada/pull/55) `broadband-availability` 36b12f2 | #54 | ISED/CRTC release May 28, 2026. Modelled 2021 dwelling locations for 50/10 Mbps availability in 38 municipalities. | Independent review reproduced all 76 estimates, three offline tests and Chromium 390/1440 passed. No address-level guarantee. CI passed. |

Next verify the 112 municipal housing profiles, automated monitoring of the 151 manual sources in #53, and integration of offline tests into CI. Preserve the registry from the latest parent when regenerating snapshots. No merge or deployment.

## 2026-12-12 · Cross-profile comparisons and release checks

- [#56](https://github.com/dd-next/to-canada/pull/56), `expansion-validation` 555a46d on #53. Discover offline pipeline and immigration tests in CI. Run the additional environment and safety scripts when present. Verify optional family data. The combined checkout passed 90 pipeline tests after the housing addition. The previous integration check also ran 12 immigration tests and two standalone checks. CI passed.
- [#57](https://github.com/dd-next/to-canada/pull/57), `municipal-housing` 2aef06c on #52. Statistics Canada 2021 Census Profile SDMX 1.3 supplies four measures for 112 CSDs. Six representative profiles checked at 375/1440. CI passed. These are historical shelter payments. Current asking rents remain unknown for these profiles.
- [#58](https://github.com/dd-next/to-canada/pull/58), `manual-source-monitor` b970170 on #53. Fingerprint 151 manual citations across 148 distinct URLs. The initial run captured 117 records, including 28 of 48 regulatory records. It left 34 unavailable due to robots policy or errors, insufficient text, redirects or non-HTTPS links. Nine tests and independent baseline review passed. The Tuesday/Friday comparison job will only run on the default branch. It never marks claims verified. Inspect changes and remaining gaps in the job summary.
- [#59](https://github.com/dd-next/to-canada/pull/59), `compare-census-housing` 4315764 on #57. All 143 principal CSDs now support historical comparisons. Review verified 572 values and 143 non-response rates. The warning at 20% is an editorial threshold. The income reference year is 2020. Four housing tests, build and Chromium 320/390/1440 passed after making the non-response label visible on phones.
- Follow-up checks for [#41](https://github.com/dd-next/to-canada/pull/41) at 7feb493 passed. Replaced a timing assumption with a wait for rendered content. The 112 supplemental profiles remain outside the recommendation model because they lack comparable current cost benchmarks. Selection, comparison and occupation pages still support them.
- Local integration used a detached worktree and patches without merging branches. The production build passed. A Chromium smoke test covered Explore, Nanaimo, Pond Inlet, Compare, Find My City, Jobs, Ottawa areas, Budget and Immigration at 375 and 1440 pixels. No page errors or horizontal page overflow. First contentful paint for the first local Explore load was 572 ms and 300 ms respectively, with 777 KiB of transferred resources each. These are single local samples. Repeat with field telemetry before drawing performance conclusions.

### Original review order before publication

All 26 implementation PRs #34–59 passed their GitHub validation jobs on December 12. The separate live LMIA check is a manual workflow input and was skipped. Pairwise Git tree checks found no conflicting changes. Production and live monitoring remain unchanged until the owner approves follow-up actions.

Review direct children of main first. For each dependency chain, review the parent before its children. Recheck the target branch and CI after any base change.

- #34 → #38 → #44 and #45
- #35 → #39 → #42 → #46 → #47 → #51 → #53 → #56 and #58
- #35 → #41
- #35 → #43 → #48 → #49 → #52 → #57 → #59
- #49 → #54 → #55
- #36, #37, #40 and #50 are independent of these chains.

Next data priorities are current rental and household benchmarks for supplemental municipalities, newer verified neighbourhood boundaries, the 18 newer municipal editions, employer and regulator pages that could not be read and further transit coverage beyond the sampled stop pairs. The payroll worksheet checks do not establish a match for each paycheque in PDOC or WebRAS. Historical, provincial and local data must keep their own geography and period.


## Publication and follow-up

The owner authorized merging, deployment, live testing and continued implementation on December 12, 2026. [#60](https://github.com/dd-next/to-canada/pull/60) merged `canada-expansion-release` into main at 1f91b74. All 27 heads from #33 through #59 are ancestors of that commit and GitHub lists each PR as merged. [Validation](https://github.com/dd-next/to-canada/actions/runs/48958198443) and [deployment](https://github.com/dd-next/to-canada/actions/runs/48958351731) succeeded. Live checks covered 26 routes and 17 file hashes, including mobile and desktop interactions with budgets, jobs, programs and area comparisons.

- The [manual validation run](https://github.com/dd-next/to-canada/actions/runs/48959093129) also passed the live LMIA source job. The [manual citation monitor](https://github.com/dd-next/to-canada/actions/runs/48959157598) saw 97 unchanged records, nine new fingerprints, four changes and 41 unavailable records. A fingerprint measures page content. It cannot establish a program’s intake status.
- Reviewed the four changed pages. The Sudbury rural closure, Kelowna recruitment instructions and Quebec engineering equivalency information agree with the cited text. The Saskatchewan directory still links to discontinued categories. Both application pages confirm the permanent Entrepreneur and Farm closures on March 27, 2025. Commit 4ae86f6 corrects the audience and links to the notices without marking the entire SINP closed. All 68 published records match the generator.
- Included the [scheduled immigration refresh](https://github.com/dd-next/to-canada/actions/runs/48959334594) at 7855dc6. Six sources succeeded. PEI returned a browser verification page instead of the draw table. The job reported an incomplete check after deploying the retained 13 PEI records through November 20. Their last successful check remains December 8.

### Reviewed branches in the second release

The `verified-city-updates` branch integrates the following PRs. All seven passed their individual validation jobs. The combined checks also cover the shared neighbourhood source link and guide date, plus both the wage period and rental scenarios.

| PR | Branch and head | Evidence, scope and limitations |
|---|---|---|
| [#61](https://github.com/dd-next/to-canada/pull/61) | `show-wage-periods` 11aa834 | Keep the three Job Bank reference periods and wrap long titles. Checked 19 rows and 11 widths from 320 to 1440 px. |
| [#62](https://github.com/dd-next/to-canada/pull/62) | `open-area-citations` 106023b | Expand sources from metric, guide, amenity and comparison links. Checked keyboard navigation, repeated activation and fragment reloads. |
| [#63](https://github.com/dd-next/to-canada/pull/63) | `current-rental-coverage` a609831 | CMHC October 2026 and StatCan Q2 2026. Verified 612 cells, including 318 average rents, 64 vacancy rates, 24 turnover measures and 48 asking prices. Forty places have no match. Whistler and Sechelt have suppressed results. |
| [#64](https://github.com/dd-next/to-canada/pull/64) | `municipal-health-coverage` cb64780 | 101 additional provincial survey panels and 11 explicit territorial gaps. CIHI scan wait coverage varies. All 112 profiles checked at 320 and 1440 px. |
| [#65](https://github.com/dd-next/to-canada/pull/65) | `payroll-reference-checks` 97cbb26 | 44 CRA PDOC examples, six Quebec table checks and two QPP examples. Maximum difference one cent per biweekly cheque after adjustments. WebRAS unavailable. See [payroll notes](PAYROLL.md). |
| [#66](https://github.com/dd-next/to-canada/pull/66) | `refresh-neighbourhood-editions` 7ffc3b0 | Verified 35 municipal editions. Imported 18 updates and two GTFS feeds across seven cities. 146 changed measurements in 143 areas. Halifax census ZIP returned HTTP 403. Preserved the dated snapshot after checking geography. |
| [#67](https://github.com/dd-next/to-canada/pull/67) | `cma-asking-rent-context` d3d20b8 | 39 of 560 room and apartment combinations have advertised prices. CMA figures are context outside the ranking. Preserve warnings on edits and hide defaults when source editions differ. |

The integrated candidate passed 114 published-data checks, 22 model checks, 20 scenario checks, 74 neighbourhood tests, 95 pipeline tests and 13 immigration tests. Chromium verified the 112 rental profiles at three widths, health disclosures at two widths, and source links across nine cities. The remaining priorities are regional household benchmarks, unverified employer and regulator pages, territorial health sources, further public transport coverage and the next official releases. The default finder still ranks 26 core profiles.
