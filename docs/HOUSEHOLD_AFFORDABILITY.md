# Household income and housing affordability

## Coverage and geography

The previous release compared four historical measures for 143 principal census subdivisions (CSDs). This release adds income, housing need, dwelling values, subsidized renting and household-type comparisons. It retains all four existing measures. Every local observation joins the principal CSD by its 2021 DGUID, including the 31 profiles that also show metropolitan information. Map markers, labels and comparisons use municipal coverage. Zooming into a municipal layer never colours a metropolitan boundary with a city value.

The December 12, 2026 import covers 143 municipalities across all provinces and territories. All 143 have published before- and after-tax medians for private households, one-person households, households of two or more, individual recipients aged 15 or older and economic families. All 143 have shelter burdens and core housing need for eligible households, renters and owners, plus the median owner-estimated dwelling value and the tenant share in subsidized housing.

| Source | Released | Fields kept |
|---|---|---|
| [2021 Census Profile, SDMX 1.3](https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/codelist/STC_CP/CL_CHARACTERISTIC/1.3) | July 13, 2022 | 2020 annual median total income before tax and income after tax. Statistic 1, total gender. Individuals 113/115, households 229/230, one person 232/233, two or more 235/236, economic families 288/289. |
| [Census Profile notes](https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/codelist/STC_CP/CL_NOTE/1.3) | September 21, 2022 | 2021 housing, 25% sample. Statistic 4 for the published all-tenure percentages, characteristics 1453 and 1466. Statistic 1 for owner and tenant shares 1470/1478, core need 1471/1479, median shelter costs 1472/1480, owner-estimated dwelling value 1474 and subsidized tenant share 1477. |
| [98-10-0057-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810005701) | July 13, 2022 | One census family without additional people. All household sizes. Couple without children, couple with children and one-parent household. Use the two 2020 median columns in 2020 dollars. |
| [98-10-0255-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810025501) | September 21, 2022, updated September 23 | Renter column, off reserve, number of private households, non-farm. Under 30% and 30% or more of income spent on shelter, for the three family types above and households without a census family. |

The Statistics Canada [table catalogue](https://www150.statcan.gc.ca/t1/wds/rest/getAllCubesListLite) also lists more recent releases. [11-10-0017-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1110001701) covers taxfiler family units through 2023. [46-10-0085-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=4610008501) covers the 2024 Canadian Housing Survey. Neither archive provides a matching set of municipal observations on 2021 boundaries. Their wider areas and different populations stay separate.

## Reading the measures

An individual recipient can live with other people. A one-person household includes one occupant. Economic families include related people living together. The household-type table instead selects one census family living without any additional household members. Income includes transfers, including pandemic supports. All income figures are annual medians in Canadian dollars. After-tax income differs from a payroll deposit.

The published 30% measure uses positive 2020 household total income before tax and 2021 shelter payments in eligible owner and tenant households outside farms and reserves. The Census Profile publishes each percentage directly. No arithmetic on tenure groups produces the combined percentage. The core housing need assessment additionally requires a shelter-cost ratio below 100%. A dwelling must fail at least one affordability, suitability or adequacy test and acceptable local alternatives must require at least 30% of income at median rent. A non-family household with a maintainer aged 15–29 attending school counts as outside core need. See notes 61, 63, 65 and 66.

The household-type renter illustration divides households at or above 30% by the sum of the two applicable bands. It excludes the inapplicable category, including zero or negative incomes. Independently rounded counts can distort small groups. Of 572 groups, 569 have nonzero denominators. The counts in both bands round to zero for couples with and without children in Souris and one-parent households in Haines Junction. These three shares remain unavailable. Pond Inlet's before- and after-tax medians for a couple without children are suppressed. They remain null even when the CSV also contains a zero placeholder.

The dwelling multiple divides the 2021 median owner-estimated dwelling value by the 2020 median annual before-tax income across all households. It does not measure transaction prices, mortgage costs or access to credit.

The [income after housing insight](https://dd-next.github.io/to-canada/insights/income-after-housing) uses 2020 median after-tax income divided by twelve less 2021 median tenant shelter costs. It compares all households and one-person households separately, including all tenures for income and all unit sizes for shelter. This difference of medians is illustrative. It cannot measure actual renter balances, the price of a new lease or current affordability. The study compares 138 places. It omits Kuujjuaq, The Pas, Watson Lake, Haines Junction and Pond Inlet at the project's editorial 20% non-response threshold. All 143 remain in profiles, Compare and maps with cautions. Budget labels personal inputs and any asking rent separately, including its geographic scope and period. Historical income never fills a budget field.

## Reproduction

Run from the repository root with the Python dependencies in `pipeline/requirements.txt`.

```sh
NORTHWARD_REFRESH=1 python3 -I pipeline/housing/affordability.py
python3 -I pipeline/tests/test_affordability.py
node scripts/check-affordability.mjs
npm run check:model
npm run data:check
npm run build
```

The fixed-edition importer uses the shared raw cache. Without `NORTHWARD_REFRESH=1`, cached source bytes and retrieval dates are reused. It checks all 572 prior shelter values and the long-form non-response rates against the current edition. If those change, review and rebuild `pipeline/housing/municipal.py` first. An incomplete join, changed structure or failed request leaves the previous `src/data/affordability.json` intact. The source registry and six municipal layers come from `src/data/affordability.ts`. Income arrays contain before-tax then after-tax medians. Renter arrays contain the below-30% count then the at-least-30% count.

For a cross-check, [Toronto CSD 3520005](https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/data/STC_CP,DF_CSD,1.3/A5.2021A00053520005.1.1453+1466.4?format=csv) reports a 32.5% burden and 19.6% core need. The [median and tenure cells](https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/data/STC_CP,DF_CSD,1.3/A5.2021A00053520005.1.229+230+1470+1474+1478+1480.1?format=csv) give $84,000 before tax, $74,000 after tax, 25.6% for owners, 40.0% for renters, a $900,000 dwelling value and $1,500 tenant cost. The two illustrative results are 10.7 times annual income and $4,667 per month after shelter. In 98-10-0255-01, Toronto renter couples with children have 66,370 below 30% and 21,550 at or above it. Their calculated share is 24.5%. Independently comparing household and one-person before- and after-tax medians in the Profile and 98-10-0057-01 yielded 572 matching cells.
