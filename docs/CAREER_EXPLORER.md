# Career Explorer

Open `/jobs/careers` from Jobs or an occupation profile. Optional public parameters are `noc`, `secondNoc` and `place`. A salary is kept in page state until the user chooses a destination. Applying the choice replaces earnings in the browser budget with individual gross amounts and keeps start months, costs, savings and the selected rental benchmark.

## Comparing work and costs

- Cities uses each occupation's Job Bank gross median for the local economic region, or a labelled provincial fallback. Hourly estimates use 37.5 hours per week for 52 weeks. Payroll is calculated separately for each worker and jurisdiction, rounded to monthly cents per worker. The balance describes a full month once everyone is working, before later stress adjustments. [Payroll](PAYROLL.md) and [city costs](CITY_PLANNING.md) document the assumptions.
- Complete rows sort by the weaker regional Job Bank outlook, then the stronger, then city name. Pay periods and methods vary and do not affect the order. Missing occupational wages, missing regional outlooks, incomplete costs and arrival shortfalls leave a place unranked. Users can compare two actual offers without an occupational wage estimate.
- The provincial comparison covers all 13 jurisdictions. The Job Bank regions 1110, 6010, 6110 and 6210 represent PEI, Yukon, Northwest Territories and Nunavut respectively.
- The employer list counts posting records on selected boards, grouped by exact published name. Listings can repeat, cover multiple jobs or be retained during outages. The outside-Canada filter requires explicit hiring evidence. LMIA links run a name search in the latest release, or search a NOC 2021 group in a province. Verify employer identity separately. Past decisions cannot establish hiring plans, work permit eligibility or sponsorship.

## Source review on December 15, 2026

The [NOC 2021 elements](https://www.statcan.gc.ca/en/subjects/standard/noc/2021/indexV1/noc-2021-v1.0-elements.csv) add project manager titles for specific fields. The IT example is 21222. Construction uses 70010. The 2,025 links across 514 of 516 groups are direct five-digit cross-references in official exclusions. Each linked role has distinct duties and may require separate qualifications.

[Statistics Canada 14-10-0444-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1410044401) supplies the unadjusted vacancy history. The initial five quarters from Q2 2025 to Q2 2026 contain 8,878 published values across Canada and the 13 jurisdictions. Each observation uses the exact five-digit NOC unit group and geography. The file retains rounding, quality A–E, unreliable F, suppression x and unavailable cells. The two end quarters support a same-season comparison. Counts cover surveyed vacancies independently of the employer directory. The work refresh rebuilds history in `vacancies.json` and related roles in `occupations.json`.

[Alberta childcare staff certification](https://www.alberta.ca/apply-for-certification) lists about four to six weeks for processing. The six-month employment deadline is separate. The free orientation course has eligibility requirements. [Yukon](https://yukon.ca/en/apply-early-childhood-educator-certification) confirms no application fee and an assessment result within 20 business days of a complete application. These figures cover individual steps only. See [licensing coverage](PROFESSIONAL_LICENSING.md).

Run `node scripts/check-careers.mjs`, `npm run jobs:check`, `npm run data:check` and `npm run typecheck` after changes.
