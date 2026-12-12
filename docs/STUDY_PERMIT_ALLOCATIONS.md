# Provincial study permit allocations

The previous Study release counted permit holders by the location of their institution. This addition covers a separate question. How many applications could enter processing under each year's federal cap, and what happened to student arrivals?

The Study and Immigration hubs both expose the allocation explorer. Share a selection with `/study/allocations?province=ON&year=2026`. All 143 profiles link through their province or territory code. Ottawa and Gatineau retain ON and QC separately. A regional allocation cannot be divided among cities, assigned to a campus, used to rank places or interpreted as approval odds. The national Insight at `/insights/international-student-cap` uses the same snapshot and links back to the explorer.

## Published plans

| Cap period | Application ceiling | Allocated application spaces | Capped approval projection or issuance target | All-group issuance target |
| --- | ---: | ---: | ---: | ---: |
| [Jan 22, 2024 to Jan 21, 2025](https://www.canada.ca/en/immigration-refugees-citizenship/news/2024/04/minister-miller-issues-statement-on-international-student-allocations-for-provinces-and-territories.html) | 606,250 | 552,095 | 291,914 projected approvals | 485,000 |
| [Jan 22 to Dec 31, 2025](https://www.canada.ca/en/immigration-refugees-citizenship/news/notices/2025-provincial-territorial-allocations-under-international-student-cap.html) | 550,162 | 550,162 | 316,276 | 437,000 |
| [Calendar 2026](https://www.canada.ca/en/immigration-refugees-citizenship/news/notices/2026-provincial-territorial-allocations-under-international-student-cap.html) | 309,670 | 309,670 | 180,000 | 408,000 |
| [2027 announcement, December 1, 2026](https://www.canada.ca/en/immigration-refugees-citizenship/news/notices/2027-provincial-territorial-allocations-international-student-cap.html) | 309,670 | 309,670 | Unpublished | 403,000 |

The Canada Gazette gives the application ceilings for [2024](https://gazette.gc.ca/rp-pr/p1/2024/2024-02-03/html/notice-avis-eng.html), [2025](https://gazette.gc.ca/rp-pr/p1/2025/2025-01-18/html/notice-avis-eng.html) and [2026](https://gazette.gc.ca/rp-pr/p1/2025/2025-12-20/html/notice-avis-eng.html). The 2027 period represents the announced year. It does not establish a letter's validity dates. The 2026 notice confirms the retrospective all-group issuance targets for 2024 and 2025.

- The 52 regional records include the final 2024 column after top-ups. Its 13 published values sum to 552,094. Keep the separate published Canada row of 552,095. The statement's earlier model and intermediate calculations do not supply the final allocations.
- IRCC gives 39 regional approval projections or issuance targets in 2024–26. The 2025 target table sums to 316,276. The accompanying paragraph says 316,267. Display the table and disclose the conflict. All 2027 regional and capped national targets remain null. The announced 2027 plan includes 150,000 new arrivals and 253,000 extensions.
- The 2025 graduate allocation was 120,068 of 550,162 spaces. Preserve both components for all 13 jurisdictions. From 2026, qualifying public master's and doctoral degrees are exempt. The scope and length of the periods affect comparisons. Change uses the published space count minus the previous cap year's count, divided by the previous count for percentages. Nunavut went from 333 spaces to zero. Subsequent percentage changes have a zero denominator and remain undefined. A positive target in 2025 or 2026 does not create spaces.
- The [IRCC PAL/TAL checker](https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/provincial-attestation-letter.html) supplies the detailed federal rules and Quebec CAQ guidance. The existing Study policy registry tracks this page. [British Columbia](https://www2.gov.bc.ca/gov/content/education-training/post-secondary-education/international-education) and [Manitoba](https://www.edu.gov.mb.ca/ie/study/att_letters.html) document provincial delivery through institutions. Manitoba's undated guidance describes the initial process. Use IRCC for current exceptions.

## Observed national outcomes

Read the Total row and annual Total columns of IRCC's [new study permit applications processed workbook](https://open.canada.ca/data/en/dataset/9b34e712-513f-44e9-babf-9df4f7256550). It counts persons in approvals, refusals and withdrawals during processing, rounded to five. The separate received-applications workbook combines temporary resident categories. No cap-only submission total can be recovered from it. A processed case may have been submitted in an earlier period. The [issuance briefing](https://www.canada.ca/en/immigration-refugees-citizenship/corporate/transparency/committees/cimm-may-04-2026/international-students.html) estimates 403,600 permits issued in 2025 including extensions.

IRCC's [national student dashboard](https://www.canada.ca/en/immigration-refugees-citizenship/corporate/reports-statistics/statistics-open-data/immigration-stats/students-workers.html) supplies annual new student arrivals and separate end-of-period counts of people holding study permits. Arrivals exclude extensions and asylum claimants. The holder series also excludes protected persons and related groups, and counts people with both study and work permits as students. Its population differs from the broader open-data year-end workbook. Keep this dashboard series intact. There is no full 2023 arrivals row. September 2026 is a partial endpoint for all three indicators.

Full-year arrivals declined from 292,830 to 114,900 in 2024–25, a 60.8% decrease. The [IRCC impact briefing](https://www.canada.ca/en/immigration-refugees-citizenship/corporate/transparency/committees/cow-may-28-2026/student-cap-impacts-institutions.html) confirms unused spaces in both years. Demand, recruitment and financial requirements also changed. The trends cannot establish a causal effect or measure local enrolment.

## Reproduction and checks

Run from the repository root after installing the pipeline dependencies.

```sh
python3 -I pipeline/study/allocations.py --check
NORTHWARD_REFRESH=1 python3 -I pipeline/study/allocations.py
python3 -I -m unittest discover -s pipeline/study -p 'test_*.py'
npm run check:model
npm run data:check
npm run study:check
npm run build
```

The first command forces live checks and writes only to the ignored raw cache. It validates the latest notice list, edition dates, provincial delivery guidance, table structure, totals, source periods, processing workbook and published figures. It compares the result to the checked-in snapshot, ignoring volatile retrieval times and raw document hashes. A changed release, unavailable source or malformed value exits unsuccessfully. Review the new edition and update the parser, text and regression cases before accepting changed figures. The second command rebuilds the snapshot with atomic replacement after validation. Without the environment flag it can replay cached source bytes.

The compact [snapshot](../src/data/permit-allocations.json) includes 13 supplemental source records with URLs, checksums and retrieval times. CoreProvider merges the records into Sources & Methods. The explorer and Insight use lazy routes. The [six offline regression cases](../pipeline/study/test_allocations.py) cover cells, geographic keys, publication periods, changed-source handling, missing values and zero allocations. Local verification on December 12, 2026 included all 68 Study tests, the read-only live check, model and app data validation, production build and Chromium at 320, 390, 768 and 1440 px. The release log tracks independent review, integration, CI and deployment for branch `study-permit-allocations`.
