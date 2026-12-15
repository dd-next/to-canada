# Family & Children

The Family page models one household of up to six people. Selecting **Apply to Budget** replaces the destination, household size, child count, monthly child care and monthly school or activity expenses. The shared budget model recomputes the household basket, housing and other expenses. The new inputs leave pay, savings, move-in costs and unrelated monthly entries intact. Removing activities explicitly clears that expense. An entered zero is valid. A missing estimate requires a household quote, even when other children have published values.

The two monthly lines stay fixed when comparing destinations. Revisit Family to check a different province’s reference, or enter the provider’s quote after any confirmed fee reduction. Child ages, tax information, custody and eligibility choices stay on the page. The benefits calculation cannot add to income. Ordinary budget links carry only public context.

## Care expenses

Checked December 15, 2026. The two Statistics Canada surveys measure different costs.

| Age used for planning | Observation | Published coverage |
| --- | --- | --- |
| 0 to 3 | 2025 mean monthly parental expense for a full-time centre, preschool or CPE, 30 or more hours a week | 12 of 13 jurisdictions |
| 4 to 5 | Same measure, separate survey age group | 5 of 13 |
| 6 to 12 attending school | April 2024 centre provider’s mean non-zero school-age daily fee times the chosen number of days, initially 20 | 13 of 13 |
| 13 to 17 | Household quote required | No automatic estimate |

The [parental expense table 42-10-0053-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=4210005301) uses 2021 province and territory DGUIDs. Retain the published 95% confidence interval around each mean, mark quality E for caution, and omit F. [Provider table 42-10-0071-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=4210007101) identifies school attendance in its jurisdiction-specific age labels. These definitions differ across Canada. The survey fee may cover a different school schedule. Both series are historical and cannot establish current local prices, subsidy eligibility or availability. Families using kindergarten, part-time, home-based or mixed arrangements should request a quote. Provincial programs have changed since collection. For example, [Alberta](https://www.alberta.ca/childcare-fees) introduced a $326.25 monthly fee for eligible full-time funded care in April 2025. Check the provider, hours, age and kindergarten restrictions.

The data are adapted from Statistics Canada under the [Statistics Canada Open Licence](https://www.statcan.gc.ca/en/reference/licence). The [jurisdiction directory](../src/data/familyPrograms.ts) links to the underlying provincial programs and agreements. Earlier agreements supply program context only. Confirm current terms with a provider or program office.

## Benefits and medical coverage

[CRA T4114(E), revision 26](https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/t4114/canada-child-benefit.html) sets the July 2026 to June 2027 Canada Child Benefit (CCB) amounts using 2025 adjusted family net income. The estimate assumes the same child ages and circumstances throughout the illustrative year. It excludes the disability supplement, provincial payments, midyear changes, and cases where children have different custody arrangements. Check the [CRA eligibility criteria](https://www.canada.ca/en/revenue-agency/services/child-family-benefits/canada-child-benefit-overview/canada-child-benefit-before-you-apply.html) for each child, including Canadian tax residence, care responsibility, temporary residence requirements and Children's Special Allowances. No amount appears until the user confirms the applicable conditions. The CRA makes the decision.

Annual maxima are $8,157 per child under six and $6,883 at ages six to 17. Up to $38,237 there is no reduction. The second bracket uses the CRA's published whole-dollar base reduction.

| Eligible children | Rate on income over $38,237 through $82,847 | Base when above $82,847 | Rate on excess over $82,847 |
| --- | ---: | ---: | ---: |
| 1 | 7% | $3,123 | 3.2% |
| 2 | 13.5% | $6,022 | 5.7% |
| 3 | 19% | $8,476 | 8% |
| 4+ | 23% | $10,260 | 9.5% |

Round the reduction to cents and cap it at the maximum. For shared custody of all children (generally 40–60% of the time), halve this household's resulting payment. Split the annual estimate into 12 monthly equivalents. The CRA generally pays monthly amounts below $20 as one lump sum. At $45,000 AFNI with one child under six, deduct $473.41 for $7,683.59 per year or about $640.30 per month. The shared custody estimate is $320.15 per month.

[Provincial and territorial amounts](https://www.canada.ca/en/revenue-agency/services/child-family-benefits/provincial-territorial-programs.html) are examples or ceilings under each linked program. [Manitoba](https://www.gov.mb.ca/fs/eia/mcb.html) takes separate applications. Québec administers its own Family Allowance. Saskatchewan’s listing describes a tax credit. Medical start dates refer only to eligible permanent residents moving from abroad under sections 3 and 4 of the [Canada Health Act Annual Report 2024–2025](https://www.canada.ca/en/health-canada/services/publications/health-system-services/canada-health-act-annual-report-2024-2025.html). The Prince Edward Island section specifies a wait for moves within Canada. Confirm an international arrival date with Health PEI. Recheck every person’s dates with the [applicable plan](https://www.canada.ca/en/health-canada/services/health-cards.html), particularly for temporary residents and children.

## School map

Contains information licensed under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61). The [K–12 layer](https://catalogue.data.gov.bc.ca/dataset/bc-schools-k-12-with-francophone-indicators) dated December 14, 2026 contains 1,406 standard public schools. We omit 21 without a point and two outside the reported district boundary. The map presents 1,383 locations, including 45 schools belonging to the francophone board (93), which has no separate polygon in the [59 geographic districts](https://catalogue.data.gov.bc.ca/dataset/school-districts-of-bc). We validate points against the original BC Albers polygons before simplifying boundaries by 100 metres and rounding coordinates to metres for display. Schools remain associated with their published board. Administrative districts cannot establish attendance zones. Locations, programs and enrolment should be confirmed with the district. Other provinces and territories have no school map in this release.

City matches rank a single [municipal Census measure](CITY_PLANNING.md) or the [regional primary care estimate](HEALTH_ACCESS.md), with optional primary care minimum and [policing CMA index](COMMUNITY_SAFETY.md) filters. Missing observations for the selected measure or filters exclude a place. This avoids treating incomplete local school or care inventories as comparable quality measures.

## Rebuild and verify

Run `NORTHWARD_REFRESH=1 python3 -I pipeline/family_planner.py` in the project Python environment for a fresh pull of the surveys and map. The script validates survey editions, labels, units, published quality and confidence bounds, map coverage, projection and district membership before writing the two extracts. Source URLs, retrieval dates and SHA-256 hashes are in the JSON snapshots. Review changes before promotion. Review the dated CCB worksheet and jurisdiction directory separately when benefits, coverage or fee policies change.

Run `node scripts/check-family.mjs` offline to verify the benefit brackets, gating, custody, fees, suppression, budgeting, privacy, rank filters and map integrity.
