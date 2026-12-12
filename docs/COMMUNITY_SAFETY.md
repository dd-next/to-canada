# Community Safety

Branch `regional-crime-severity` builds on `40c3aab`. The earlier profiles contained two years of overall Crime Severity Index (CSI) values for 34 named services in Alberta and British Columbia. Their fixed reference snapshot and standalone verification remain in the repository.

## Coverage in the July 22, 2026 edition

| Geography | Coverage | Where it appears |
| --- | --- | --- |
| Canada | Published national index for each measure | Benchmark on profiles, maps and Compare |
| Provinces and territories | All 13, covering all 143 profiles | Separate province and territory layers, Compare and profiles |
| Policing census metropolitan areas (CMAs) | 37 distinct full CMAs linked to 38 profiles | Separate CMA layers, Compare and profiles |
| Ottawa–Gatineau | One full policing CMA and two separately published provincial parts | Both cities share the whole CMA on maps and in Compare. Each profile also offers its provincial part. |
| Police services | 133 reviewed service identifiers across all 13 jurisdictions, including the original 34 | Profiles only, under the official service name and code |

The 2020–2025 window provides six annual observations spanning five years. The snapshot contains 3,315 published index values and 558 published year-over-year percentages across 186 geographies. Of the 33 unfilled index cells, 24 were unavailable from the publisher and nine predate a boundary change. All three measures span the full window for 179 geographies. The five newer linked CMAs of Fredericton, Drummondville, Red Deer, Kamloops and Nanaimo begin in 2021. Haines Junction has observations from 2023. Earlier rural La Ronge observations were excluded after the northern Saskatchewan boundary revision described in note 25 of table 35-10-0061-01.

Service coverage includes 104 respondents labelled municipal, 24 rural detachments and five Quebec Provincial Police areas. A respondent labelled municipal can serve an area different from the census subdivision (CSD). Tofino, Ucluelet, Golden and Jasper only have separate rural context here. No verified service link is included for Baie-Comeau, Churchill, Drummondville, Kuujjuaq, Labrador City, Lunenburg, Moncton, Sept-Îles, Val-d'Or or Wolfville. These profiles still show the broader geography explicitly. A missing link says nothing about police availability.

## Interpretation and eligibility

Statistics Canada weights reported offences by the seriousness of actual court sentences, adjusts for resident population and standardizes each index to Canada in 2006 at 100. The overall index includes traffic, drug and other federal statute violations. Violent and non-violent CSI are separate indices. They should not be added. The chart compares each selected index with the published national series. Annual percentages are the publisher's own figures. Recomputing them from the displayed rounded values can change the final digit.

Tourism, commuters and seasonal activity can affect reported incidents without adding residents. Recording practices, policing boundaries, offence weights and small populations can all affect changes. Use extra caution below 5,000 residents. Statistics Canada withholds CSI for police service populations below 1,000. The 2025 national data omit some RCMP national security incidents. The 2024–2025 Kingston and Saint John records carry specific undercount warnings. Their values remain visible outside the colour scales and Finder eligibility. No safety score, street-level risk estimate or best/worst designation is inferred.

The eight Explore layers cover the three indices and the overall annual percentage change at each of two separate geographic levels. Crime severity appears on markers with their reporting areas named. At regional zoom, polygon fills require a matching 2021 Census CMA, census agglomeration or provincial part. Police and provincial figures have different boundaries and never fill these shapes. Compare uses the same series. `finderSafety(place)` returns the latest full policing CMA and the Canadian overall benchmark for 36 eligible profiles. It returns `null` for a missing or flagged CMA. Province, territory, partial CMA and service values cannot fill that gap. The shared Finder controls and release record are integrated separately.

## Primary sources and identifiers

Statistics Canada publishes all nine annual tables through the Uniform Crime Reporting Survey (3302) under the Statistics Canada Open Licence. The source landing pages and full CSV archives were checked on December 12, 2026.

| Table | Areas |
| --- | --- |
| [35-10-0026-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3510002601) | National, provincial, territorial, policing CMA and CMA part |
| [35-10-0186-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3510018601) | Atlantic police services |
| [35-10-0187-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3510018701) | Quebec police services |
| [35-10-0188-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3510018801) | Ontario police services |
| [35-10-0189-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3510018901) | Manitoba police services |
| [35-10-0061-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3510006101) | Saskatchewan police services |
| [35-10-0190-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3510019001) | Alberta police services |
| [35-10-0063-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3510006301) | British Columbia police services |
| [35-10-0064-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3510006401) | Territorial police services |

The full Census CMA identifiers in `public/data/places.json` and the reviewed CSD hierarchy in `src/data/municipal-rents.json` from [98-10-0003-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810000301) identify candidate series. UCR policing CMAs retain their own `2021A0035` DGUIDs. UCR note 52 warns that police and census coverage can differ. `pipeline/police-services.csv` records explicit named context links with respondent DGUIDs prefixed `2021A0025`. The pipeline verifies the CSD, respondent, province and full label. It never joins by similar spelling. For example, Nanaimo has distinct series for the policing CMA (106.02 in 2025) and the municipal RCMP service area (113.61).

## Refresh and checks

Run from the repository root after installing the pipeline requirements.

```sh
python3 -I pipeline/safety.py
python3 -I pipeline/safety.py --online
python3 -I pipeline/safety.py --refresh
python3 -I -m unittest discover -s pipeline/tests -p 'test_crime_severity.py'
python3 -I pipeline/tests/test_municipal_safety.py --online
npm run check:model
npm run data:check
npm run typecheck
npm run build
```

The refresh reads the [WDS release catalogue](https://www150.statcan.gc.ca/t1/wds/rest/getAllCubesListLite) and nine ZIP archives. It compares parent province or territory rows across tables, checks archived footnotes, units, IDs, dates and the six-year window, and stages both JSON files only after validation. An unavailable archive, changed notes, inconsistent totals or missing required cells fail the run before publication. Review changed notes and update the geographic limits, checks and note fingerprints before accepting a new edition. The registry retains the last successful dates. Each table's SHA-256 is in `src/data/crime-severity.json`. Service histories load with the profile route from `src/data/police-services.json`.

Local checks passed for the official archives and landing pages, 103 pipeline tests including eight CSI tests, the original 34-service regression, the eight map layers, comparison and Finder exclusions, type checking and production build. Chromium checks covered 320, 390, 768 and 1440 px, keyboard navigation, area selection, unavailable data and undercount warnings. Test the production routes `/place/toronto#community-safety`, `/place/banff#community-safety`, `/?metric=csi_metro`, `/compare?compare=toronto,kingston,iqaluit` and `/sources#statcan-35-10-0026-01` after integration. See the shared implementation log for independent review, PR, CI and deployment status.
