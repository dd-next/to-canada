# Expansion roadmap

Baseline [audit](PLATFORM_AUDIT.md) and [work log](IMPLEMENTATION_PROGRESS.md). Each row has its own review and validation gate. Independent imports and calculations can proceed in parallel. Dependent changes should be reviewed in order. Merge and deployment require owner approval.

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
