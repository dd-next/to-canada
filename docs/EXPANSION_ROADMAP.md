# Expansion roadmap

## Personal Relocation Planner · December 15, 2026

The [release record](IMPLEMENTATION_PROGRESS.md#personal-relocation-planner--december-15-2026) connects seven areas of work. Further expansion depends on coverage and source review.

- Check the transition from the rural pilot on January 1, 2027, the IRCC funds tables and designation lists outside the four published areas. Keep PEI invitation history dated to the last verified draw table.
- Seek comparable advertised rents in more markets, deposit rules for New Brunswick and PEI, and more local tariffs. Keep signed-lease, survey and listing observations distinct.
- Expand school district maps beyond British Columbia, provincial benefit rules and child care observations where estimates were suppressed.
- Extend quarterly vacancy history and jurisdiction-specific licensing details when a regulator publishes comparable requirements, fees and timelines.
- Verify health, fire, air, flood and safety layers city by city. Revisit partial census tracts only with suitable boundaries or smaller-area evidence.

## Rental coverage · December 12, 2026

[Rental budget methods](CITY_PLANNING.md#choose-a-rent-benchmark) record a separate CMHC comparison for 95 one-bedroom budgets. The default listing comparison still covers 36. Keep expanding current advertised rents when Statistics Canada releases eligible areas. Check updated regional baskets, official coverage for Whitehorse and Iqaluit, and complete Campbellton geography before adding any of those inputs. Recheck the 2026 release counts when the source editions change.

## Community data · scope and remaining work

All seven sections were published in [#76](https://github.com/dd-next/to-canada/pull/76) on December 12, 2026. [Production checks](IMPLEMENTATION_PROGRESS.md#publication-and-production-verification) include the subsequent automatic immigration update and PEI failure alert. The baseline is [#68](https://github.com/dd-next/to-canada/pull/68). [Implementation progress](IMPLEMENTATION_PROGRESS.md) records reviewed branches, checks, delivery and deployment. Follow each linked methods page for official tables, vintages and field definitions.

| Stage | Previous coverage | New coverage and evidence | Limitations and next work |
|---|---|---|---|
| [1 · Income and housing](HOUSEHOLD_AFFORDABILITY.md) | Broad-area income and rents, no equivalent municipal layers | Census Profile and Statistics Canada 98-10-0057 and 98-10-0255 supply six layers across 143 CSDs. Keep household, family and individual income separate. 569 of 572 renter groups are usable. The Insights calculation uses 138 comparable places. | Preserve suppressed medians in Pond Inlet and exclude five high non-response areas from the study. Replace 2020 income and 2021 shelter measures together when new Census data arrive. |
| [2 · Community safety](COMMUNITY_SAFETY.md) | 34 named police services | Nine Statistics Canada tables including 35-10-0026-01. Eight layers for 2020–25, 13 jurisdictions covering 143 profiles, 38 matches to 37 policing CMAs and 133 service areas including the original 34. | Hold back Kingston and Saint John from colour scales and area filters. Verify revised reporting before re-enabling. Retain separate service, policing and census geography. |
| [3 · Study](STUDY.md) | 31 study profiles, 30 places with linked schools, 868 mapped DLI numbers, broad Census fields only | IRCC lists 1,099 DLIs including 615 with PGWP program flags. Of these, 958 map to 114 places and 112 have PGWP listings. Study covers all 143 profiles. Table 98-10-0403-01 adds 3,771 associations between 510 NOCs and 398 four-digit CIP fields. | Of 117 permit series, 11 are comparable and 106 have wide bounds. Another 26 show provincial or territorial context. Review 24 ambiguous and 10 unresolved place names and seek campus and program level evidence. No inference of eligibility or residence. |
| [4 · Study permits](STUDY_PERMIT_ALLOCATIONS.md) | Attestation guidance, no provincial cap history | IRCC and Canada Gazette notices, provincial attestation authorities and official national outcomes. 52 allocation rows for 2024–27 and 39 published regional targets. Application processing, arrivals, issuance and valid holders have distinct periods. | Check for 2027 targets and actual cap-only submissions. IRCC reports 552,095 spaces for 2024 while regional rows total 552,094. The 2025 target appears as 316,267 and 316,276. Preserve both discrepancies. Approximate issuance is available for 2025. |
| [5 · Licensing](PROFESSIONAL_LICENSING.md) | 217 records, 32 NOCs, 48 sources and 15 NOCs with nationwide coverage | 486 records, 50 NOCs, 54 pathways, 152 sources including provincial regulators and national examination bodies. 36 occupations cover all 13 jurisdictions. 411 regulated, 45 conditional and 30 unconfirmed. | Fee components for 159 records, dates or deadlines for 117 and pre-arrival detail for 51. Verify local fees, timelines and remaining title restrictions. An exam fee does not establish the whole cost. |
| [6 · Healthcare](HEALTH_ACCESS.md) | Province-level access and imaging | CIHI, CCHS, Statistics Canada geography and facility files connect 123 places to regular primary care and 122 to same-day or next-day estimates. Regional physician supply covers 98 and emergency waits cover 78. Historical hospital records cover 132. | Keep PEI and territorial totals separate. The family doctor series ends in 2013 and hospital records date to 2019–20. Follow up on Ontario supply, regional CT/MRI data and updated facility lists. Walk-in and waitlist links do not establish real-time availability. |
| [7 · Source refresh](SOURCE_REFRESH.md) | 68 automated release checks, 151 manual records, 41 previously unavailable citations and 641 jobs | On the original 234 sources, 112 live release checks, 12 fixed edition checks and 107 manual records. Verified 99 Halifax tract populations via 98-10-0014-01. All 26 employer boards yielded 632 open listings after reading Canopy Growth. The final monitor read 219 of 249 citations. | Keep checking PEI notices manually while human verification is required. Retain prior Job Bank values when the official file host blocks downloads. Full Halifax profiles need an accessible archive. Review citation changes and automate more municipal imports. |

### Cross-stage work

[Find My City](CITY_PLANNING.md) supports 36 default budget comparisons and a separate Census sort for 143 municipalities. The next coverage priority is matching more current advertised rents to the correct areas. The vacancy survey covers 55 separate economic regions. Check for a usable crosswalk to its seven pooled areas and review missing pay and outlook series after the next accessible Job Bank release. Keep the household scenario and historic Census comparisons separate.

[Release checks and publication](IMPLEMENTATION_PROGRESS.md) cover all seven stages. The [source audit](SOURCE_REFRESH.md) distinguishes the original source population, the enlarged registry and the separate feed schedules. Recheck every changed or unavailable citation before upgrading an eligibility claim.

## Previous roadmap

Baseline [audit](PLATFORM_AUDIT.md) and [work log](IMPLEMENTATION_PROGRESS.md). Each row has its own review and validation gate. Independent imports and calculations can proceed in parallel. Dependent changes should be reviewed in order. The owner authorized merging and publishing this release on December 12, 2026.

| Stage | Depends on | Acceptance criteria |
|---|---|---|
| 1. Geography | StatCan geography vintage | At least 100 distinct places including small and northern communities. Start with the 12 BC and Alberta municipalities in the log. Verify CSD identifiers, points, profiles, gaps, map, search, filters and comparisons. Label municipal, metropolitan, regional and provincial scope separately. |
| 2. Living costs | Geography for defaults | Reconcile provincial and annual payroll examples with CRA and Revenu Québec. Editable household rent or ownership, utilities, communications, food, transport, car, insurance, children, health and moving costs. Show balance, required salary and runway without overlapping baskets. |
| 3. Jobs | Geography and NOC | Verify additional feeds, dates, duplicates, pay, demand, employers and international eligibility. Separate LMIA history. Document licensing, exams, foreign credential recognition, costs and timelines by province and occupation. |
| 4. Daily life | Geography | Compare physicians, hospitals, waits, schools, childcare, GTFS, ferries, car-free access, safety, climate, wildfire, air, broadband and service access with coverage limits. |
| 5. Immigration | Geography and jobs | Verify PNP and federal program status, draws, community boundaries, designated employers and settlement support for Express Entry, RCIP, FCIP and AIP as applicable. |
| 6. Neighbourhoods | Municipal identifiers | Add cities and current boundaries, join compatible census vintages and compare areas. Report unmatched areas separately. |
| 7. Find My City | 1–6, coverage metadata | Rank by profession, family budget and preferences. Explain weights, contributions, compromises and completeness. Removing a value cannot improve the score. |
| 8. Sources | All imports, continuous | Replace manual checks with tested edition checks where possible. Preserve dated last-good snapshots on failure. Document remaining manual steps, geography, period, method and estimates. |
| 9. UX and QA | Every stage | Verify desktop and mobile flows, keyboard access, responsive layout, loading cost, tests, build, independent review and GitHub checks. Preserve project styling. |

Keep unsupported data missing. Never transfer a regional figure to a municipality without its geographic label. Record source dates separately from retrieval dates.


## December 12 release and follow-up

The [first release](https://github.com/dd-next/to-canada/pull/60) brought all nine stages to [GitHub Pages](https://dd-next.github.io/to-canada/). The [work log](IMPLEMENTATION_PROGRESS.md) links each review and notes gaps. The follow-up branch `verified-city-updates` combines the changes below.

| Stages | Verified scope | Remaining work |
|---|---|---|
| 1, 2, 7 | 143 places, current rental surveys in 72 additional areas, advertised rents in 12 additional CMAs, 44 CRA calculator examples. | Seek costs for missing households and local transport before expanding the default ranking beyond 26 places. Keep suppressed values missing. Recheck Quebec against WebRAS when available. |
| 3, 4 | 641 jobs at the December 12 snapshot. Provincial health information or an explicit coverage gap in all 143 profiles. | Verify employer and regulator pages that failed, add local services and test transit beyond the five sampled stop pairs. |
| 5 | Confirmed the Saskatchewan Entrepreneur and Farm closures on both application pages. Separate community intake from federal status. | Recheck other provincial streams individually and verify the federal rural transition in January 2027. |
| 6, 8 | 18 refreshed municipal datasets and two transit feeds. All 35 supported catalogue checks matched. The manual source monitor ran on main. | Keep manual review for both transit feeds and failed pages. Obtain a readable Halifax census archive and confirm newer compatible boundaries before changing geography. |
| 9 | Mobile and desktop production checks caught incomplete wage periods, a narrow-screen title and collapsed source disclosures. | Repeat deployment verification against the final main commit and inspect the next scheduled refresh reports. |
