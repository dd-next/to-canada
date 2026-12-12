# to Canada platform audit · December 12, 2026

This audit covers published data, imports, calculations and user workflows. The baseline is commit `ecc74249`. December 12 is the review date. Each indicator has its own reference period, and each publication has its own release date.

**The main risk for someone choosing a city is treating asking rent, average rent across existing units and their own move-in costs as interchangeable.** In Toronto, the average advertised rent for a two-bedroom apartment was CAD 2,650 per month in Q2 2026. In October 2026 the average rent in the stock surveyed by CMHC was CAD 2,046. The difference cannot establish how much extra a new tenant pays. Both the periods and the samples differ. Insights uses the latest common period, matching October 2025 with Q4 2025.

## Scope

| Measure | Before | After |
|---|---:|---:|
| Places | 31 | 31 |
| Indicators in the core dataset | 85 | 92 |
| Observation rows | 2,554 | 2,755 |
| Numeric values | 2,436 | 2,589 |
| Sources in the central registry | 222 | 223 |
| Sources with a freshness classification | 96 | 223 |

Seven new indicators contribute 152 numeric values. Filling the missing headline estimate for Iqaluit adds one more. Its municipal estimate appears in two places. The expanded dataset retains all previously populated cells. The new CMHC release changed 138 values. These counts exclude separate directories, time series and occupation tables.

| Section | Indicators | Rows with a value / published rows | Limits on interpretation |
|---|---:|---:|---|
| Housing | 18 | 395 / 518 | Unit type and survey coverage. See the table by place below |
| Population and daily life | 16 | 484 / 496 | 2021 Census and July 1, 2025 population estimates |
| Work | 7 | 217 / 217 | 113 values describe economic regions, provinces or territories |
| Budget | 8 | 218 / 218 | All values refer to Market Basket Measure (MBM) regions |
| Climate | 32 | 958 / 968 | Reference weather stations and 1991–2020 normals |
| Immigration | 6 | 171 / 183 | Different years for admissions, tax records and retention |
| Study | 5 | 146 / 155 | Some permit records cannot be assigned to a specific campus |

The denominators include only published rows. Some combinations of place and indicator have no row at all. The proportion of populated rows therefore cannot measure national coverage. The 31 places comprise 24 whole census metropolitan areas (CMAs), the two provincial parts of Ottawa–Gatineau, four census agglomerations (CAs) and the municipality of Iqaluit.

## Findings and fixes

| Priority | Problem | Change and verification |
|---|---|---|
| High | Budget and Compare could show a favourable scenario despite a cash shortfall on arrival | CAD 1,000 in savings and CAD 1,500 in upfront costs now show an immediate CAD 500 shortfall even with a monthly surplus. Calculations round to cents, and missing required expenses block the total. The form supports separate utilities and manual rent. Tests cover shared scenario links |
| High | City program lists included pilots with unconfirmed geographic coverage | Filters now account for the province, eligible pilot communities and Quebec exceptions. Toronto results fell from 26 to 17 and Montréal from 23 to 7 in this snapshot. The full directory retains entries without a city match |
| High | A new CMHC release could break comparisons before StatCan published the corresponding quarter | The map and profiles use October 2026. The comparison uses the latest period available in both series. The median relative gap was +17% across 24 CMAs. The calculation stops with an explicit error if no period matches |
| High | Study could keep using an outdated proof-of-funds requirement | The page checks the next review date on load. Expired and partial evidence limits automatic calculations. The comparison of successive 12-month windows and the source labels were corrected |
| High | The LFS import read the shortened StatCan identifier for St. John’s as 031 | The code is checked against the place record for 001. Unemployment averaged 6.5% over the three months ending November 2026, down 1.0 percentage point year over year. Unemployment fell in 16 of 24 whole CMAs. Only two absolute changes exceeded 1.96 standard errors of the difference. The median calculation now handles even sample sizes correctly |
| Medium | Climate and immigrant retention layers could appear blank | Dedicated layers now compare matching stations or provinces. Broader geographic substitutes stay out of city rankings. Checks cover 72 layer variants. Insights no longer links to unavailable map layers |
| Medium | Sources could report full coverage with only 85% of values present | Full coverage requires all indicators for the place’s own geography without coverage limitations. Station, MBM and regional values are identified separately. Checks require a reason for missing data and an allowed source for each value |
| Medium | Occupation searches could match a city name, and some jobs appeared in the wrong city | Corrected title matching, location associations for 11 listings and deadlines with a precise time. Original verification dates are preserved. Broader occupational groups show the level of detail available |
| Medium | Neighbourhood maps hid published data and some quality warnings | Available city and indicator combinations rose from 55 to 111, exposing 6,056 previously collected values. The interface now shows quality and coverage warnings and sorts names correctly |
| Medium | The same Census release showed inconsistent retrieval dates, and the registry missed embedded sources | Shared releases retain the notes from each section and the latest retrieval date. Checks now cover 83 neighbourhood sources, 40 licensing sources, two vacancy tables and the Job Bank outlook |

## Primary data and cross-checks

- **Rent.** [StatCan 46-10-0092-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=4610009201) adds room asking rents in 25 places, two-bedroom houses in 13 and houses with three or more bedrooms in 21. Paid rent for apartments with three or more bedrooms is available only in Montréal and Québec City, with a quality caution for Québec City. Paid rent is a three-quarter moving average. Explore, Compare and Budget distinguish rooms from studios. Year-over-year comparisons check both quarters, including StatCan’s modelled estimates for Q2 and Q3 2025.
- **Rental stock.** The audit used 28 centre workbooks from the December 8, 2026 release of the [CMHC Rental Market Survey](https://www.cmhc-schl.gc.ca/professionals/housing-markets-data-and-research/housing-data/data-tables/rental-market/rental-market-report-data-tables). The workbooks supplied 139 of 140 values. Windsor lacked a rent estimate for apartments with three or more bedrooms. Total vacancy and average two-bedroom rent matched Canada Table 1.0 in all 54 comparisons across 27 centres. Yellowknife uses the local workbook. Toronto’s vacancy rate rose from 3.0% to 3.6%. The survey covers privately initiated rental apartment structures with at least three units.
- **Population.** The new [StatCan 17-10-0155-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1710015501) municipal series complements the [17-10-0148-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1710014801) area series. On July 1, 2025 the Toronto municipality had an estimated 3,271,830 residents and the CMA had 7,108,874. The Iqaluit estimate was 8,612, compared with a 2021 Census count of 7,429. The 2025 estimates are preliminary.
- **Language and commuting.** Eight Census tables were reprocessed. New indicators for 30 places cover [the ability to converse in English](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810017501) and [mean one-way commute time](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810045701). Toronto recorded 95.6% and 29.8 minutes. The language measure includes bilingual residents of all ages and excludes institutional residents. It does not establish which language people use at work. The commuting sample covers employed people aged 15 and over in private households, including those without a fixed workplace. It excludes people working at home. May 2021 reflects pandemic conditions.
- **Expenses.** The audit checked the October 2026 [Consumer Price Index](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810000401) and the 2025 [Market Basket Measure](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1110006601). Budget now links to the [CRA payroll deductions calculator](https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/payroll-deductions-online-calculator.html) and [FCAC guidance on renting costs](https://www.canada.ca/en/financial-consumer-agency/services/renting-first-apartment.html). Users enter take-home income. Quebec also uses WebRAS. The MBM population class for Gatineau remains an assumption. The Nunavut reference family has five members.

## Rent by place

All amounts are monthly averages in CAD. The first seven numeric columns show StatCan asking rents for Q2 2026. The numbers in the headings indicate bedroom counts. The final two columns show October 2026 CMHC figures. The vacancy rate covers all apartment sizes. A dash means the dataset has no usable estimate. A dagger (†) marks a publisher quality warning.

| Place | Room | Studio | Apt. 1 | Apt. 2 | Apt. 3+ | House 2 | House 3+ | CMHC 2 | Vacancy |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Abbotsford–Mission | — | — | 1560 | 1890 | — | — | 3050 | 1630 | 4.1% |
| Brandon | — | — | — | — | — | — | — | — | — |
| Calgary | 710 | 1320 | 1550 | 1890 | 2180 | 1980 | 2470 | 1913 | 6.6% |
| Charlottetown | — | — | — | — | — | — | — | 1354 | 2.3% |
| Edmonton | 670 | 1070 | 1260 | 1570 | 1910 | 1630 | 2050 | 1641 | 5.1% |
| Fredericton | 660 | — | 1430 | 1670 | 2070 | — | — | 1497 | 1.9% |
| Gatineau | 690 | 1070 | 1440 | 1700 | 1910 | — | 2230 | 1546 | 6.5% |
| Greater Sudbury | 710 | — | 1630 | 1940 | 2580 | — | 3110† | 1678 | 1.6% |
| Halifax | 870 | 1560 | 1880 | 2400 | 2940 | 2100† | 2800 | 1926 | 2.5% |
| Hamilton | 770 | 1470 | 1720 | 2150 | 2540 | 2240 | 2920 | 1684 | 4.7% |
| Iqaluit | — | — | — | — | — | — | — | — | — |
| Kelowna | 870 | — | 1880 | 2330 | — | — | 3400 | 1985 | 8.1% |
| Kitchener–Waterloo | 770 | 1470 | 1740 | 2120 | 2410 | 2210 | 2760 | 1862 | 4.6% |
| London | 750 | 1300 | 1560 | 1920 | 2400 | 2090 | 2590 | 1736 | 6.1% |
| Moncton | 680 | — | 1290 | 1460 | 1810 | — | 1970 | 1497 | 3.6% |
| Montréal | 720 | 1250 | 1480 | 1820 | 2260 | — | 2820 | 1391 | 5.0% |
| Ottawa | 850 | 1550 | 1900 | 2360 | 2740 | 2490 | 3030 | 2040 | 3.8% |
| Québec City | 580 | 960 | 1210 | 1460 | — | — | 2300† | 1312 | 2.8% |
| Regina | 650 | 970 | 1250 | 1480 | 1860 | 1500 | 1930 | 1496 | 3.7% |
| Saint John | 660 | — | 1230 | 1530 | 1660 | — | — | 1338 | 2.5% |
| Saskatoon | 690 | 1140† | 1340 | 1620 | 2020 | 1790 | 2240 | 1584 | 5.4% |
| Sherbrooke | 490 | 790† | 1040 | 1300 | 1540 | — | — | 1114 | 2.5% |
| St. John's | 680 | — | 1270 | 1530 | 2080 | — | — | 1425 | 2.9% |
| Thunder Bay | 700 | — | 1470 | 1980 | — | — | 2570† | 1557 | 3.9% |
| Toronto | 840 | 1750 | 2090 | 2650 | 3270 | 2710 | 3630 | 2046 | 3.6% |
| Vancouver | 1010 | 2000 | 2280 | 3030 | 4150 | 2740 | 4950 | 2419 | 3.6% |
| Victoria | 950 | 1670 | 2040 | 2640 | 3260 | — | — | 2159 | 3.1% |
| Whitehorse | — | — | — | — | — | — | — | — | — |
| Windsor | 630 | 1190 | 1520 | 1850 | 2050 | 1930 | 2300 | 1500 | 5.8% |
| Winnipeg | 600 | 1060 | 1320 | 1660 | 1970 | 1630 | 2170 | 1600 | 3.8% |
| Yellowknife | — | — | — | — | — | — | — | 2272 | 1.5% |
| **Places with data out of 31** | 25 | 18 | 26 | 26 | 22 | 13 | 21 | 28 | 28 |

## Remaining limitations

**Jobs and income.** The December 11 Jobs snapshot contains 560 listings from 23 sources. The latest run verified 522. The other 38 retain their previous verification dates because Canopy Growth was unavailable. Of all listings, 151 have no link to a place on the platform, including jobs available across Canada. Only 35 specify a closing date, and 28 are marked for international candidates. Listing counts cannot establish total demand for an occupation or an applicant’s chance of getting hired.

The Q2 2026 [StatCan JVWS 14-10-0444-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1410044401) check covered 31 places and 516 occupations. Of the 15,996 combinations, 1,752 (11.0%) had a vacancy count for the exact five-digit NOC code in the primary economic region. Another 3,716 matched the code only at the provincial level, 9,845 referred to a broader occupational group and 683 had no usable estimate. In some territories the economic region covers the entire territory. Places may share a region. These counts describe search coverage. Adding displayed vacancies across cities and occupations would double-count some figures. Offered wages and the earnings of existing workers come from different surveys.

**Immigration.** The directory contains 68 programs and reference pages. Eighteen have an explicit status. Most descriptions were originally checked on November 4–5. The Northwest Territories intake closure for 2025 no longer carries over to future years. The interface shows the published tie-breaking time for 383 of 459 Express Entry rounds. The audit checked the [IRCC CRS criteria](https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/check-score/crs-criteria.html), including labour market integration. Of 92 saved profiles, 89 match in every score component. Three cases cover [two known discrepancies with the IRCC calculator](CRS_CALCULATOR.md) involving TCF and PTE Core. The audit did not rerun all 92 profiles online. IRCC determines the final score and eligibility.

**Employers and services.** Structural checks covered 448,552 historical LMIA rows across 40 non-overlapping periods through June 30, 2026. Employers can appear multiple times, and past decisions give no assurance of current hiring or relocation support. Services checks passed for 1,908 records across 35 categories. The audit did not verify every external website or appointment availability.

**Study.** Of 1,099 designated learning institutions (DLIs), 223 lack a type. Place-name matching leaves 24 ambiguous and 10 unresolved names. The tuition mapping covers 660 of the 1,096 Classification of Instructional Programs (CIP) codes on the IRCC list. The remaining codes need confirmation of the group and rate. Only five places have comparable city-level permit flow estimates. A group average cannot establish the fee for a specific program or eligibility for a post-graduation work permit (PGWP).

**Neighbourhoods.** Eight cities account for 1,234 areas. Population counts are missing for 231 areas, including 124 in Edmonton and 107 in Calgary. Data for 216 neighbourhoods in Vancouver and Winnipeg come from the 2016 Census. Boundary changes require a geographic crosswalk before population figures can be reassigned, even where names match.

**Freshness.** Of 223 registry entries, 33 had confirmation of the current edition at their last automated check on December 8–12, 15 are fixed releases and 175 require manual verification. A manual classification alone does not establish that a source is outdated. Ten sources have partial downloads, including MIFI and nine licensing sources. Retrieval dates, source checks, release dates and observation periods differ. Some directories and external links still require verification.

## Missing sources and indicators

The highest priorities are gaps that could change someone’s decision to relocate or apply. The links identify candidates for further integration. The table records any access problems encountered.

| Priority | Source | Data to add and checks to run |
|---|---|---|
| 1 | [MIFI Québec](https://www.quebec.ca/en/education/study-quebec/required-conditions/costs-studies) and institutional fee schedules | Add proof-of-funds requirements by household composition and application date, plus program fees, mandatory charges and insurance by campus and academic year. MIFI returned HTTP 405 with a human verification page. Quebec amounts still require manual verification |
| 1 | [PEI EOI](https://www.princeedwardisland.ca/en/information/office-of-immigration/expression-of-interest-draws), [Ontario](https://www.ontario.ca/page/ontario-immigrant-nominee-program-oinp), [BC](https://www.welcomebc.ca/immigrate-to-b-c), [Alberta](https://www.alberta.ca/alberta-advantage-immigration-program), [Manitoba](https://immigratemanitoba.com/), Saskatchewan, New Brunswick and Québec Arrima portals | Verify intake openings and pauses by stream, dates, scores, occupations and invitation counts. Check designated employers by pilot community. PEI returned a challenge page with HTTP 200. The snapshot retains 13 rounds verified on December 8 |
| 1 | [CMHC Housing Market Information Portal](https://www03.cmhc-schl.gc.ca/hmip-pimh/en) and municipal and territorial rental surveys | Add rents at turnover and renewal, median and interquartile range, sample size and included services. Prioritize Charlottetown, Brandon, Whitehorse, Yellowknife and Iqaluit. Preserve unit type and survey boundaries. Keep asking rents separate from average rents across the stock |
| 1 | [CRA](https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/payroll-deductions-online-calculator.html), Revenu Québec WebRAS, provincial tenancy rules and child care fee schedules | Calculate household take-home income by tax year, province and pay frequency. Show deposits, first payments, utilities, child care costs and availability of subsidized spaces separately. Verify reference calculations for each province |
| 2 | [Job Bank archive, ESDC](https://open.canada.ca/data/en/dataset/ea639e28-c0fc-48bf-b5dd-b8899bd43072) | Count new listings by month, NOC, region, pay range and access for applicants abroad where those fields are published. Jobs now links to the official archive. The catalogue listed the November release. CSV access returned 403, so no archive rows were imported. Identify repeat postings separately |
| 2 | [CICIC](https://www.cicic.ca/) and provincial professional regulators | Coverage currently spans 16 NOC codes. Prioritize occupations requiring registration. Record jurisdiction, regulator, exam costs, recognition of foreign experience, processing times and review dates |
| 2 | [StatCan 18-10-0245-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810024501) and municipal rates | Track a consistent monthly grocery basket, unit prices, transit passes and utility bills at fixed consumption. Show the geography of each item. Avoid counting expenses already included in the MBM twice |
| 2 | [Winnipeg 2021 Census](https://www.winnipeg.ca/census/2021/), [Montréal open data](https://donnees.montreal.ca/dataset/profils-menages-logements) and municipal data from Vancouver, Edmonton and Calgary | Update older boundaries and population counts. Add renter share, housing costs and crowding. Check boundary identifiers, year and population on comparable areas |
| 3 | [CIHI](https://www.cihi.ca/en), provincial health authorities and local transit GTFS schedules | Add primary care access, median and 90th percentile wait times by service, evening and weekend service intervals, and the share of residents within 30 and 60 minutes of work. Record geography, period, schedule and exclusions for each estimate |

## Reproducing the checks

With dependencies installed, run the following commands from the repository root.

```sh
npm run check:model
npm run data:check
npm run neighbourhoods:check
npm run jobs:check
npm run check:directories
npm run build
```

See [validate.yml](../.github/workflows/validate.yml) for the full list. All 25 local validation steps passed, including 369 Python tests and 111 published-data checks. The production build also passed. Chromium checks covered section landing pages, Study, the source registry, place profiles, Budget, Insights and map navigation at multiple screen sizes. Snapshot checks run offline. Downloading the original tables again requires access to the publishers.

Use [observations](../public/data/observations.json), [indicator definitions](../public/data/metrics.json), the [registry](../public/data/sources.json) and [freshness classifications](../public/data/freshness-checks.json) to reproduce the counts. Count each `placeId` and `metricId` pair with a numeric value once. For vacancies, use the first economic region for the place and element 0 of each NOC pair in the [JVWS table](../public/data/vacancies.json). An exact regional match requires the full occupation code and scope 0.
