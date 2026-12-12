# Housing and household costs pipeline (workstream A)

Rebuild everything (from the raw cache, or the network when a file is missing):

    python3 -I pipeline/housing/run.py            # from the repo root
    NORTHWARD_REFRESH=1 python3 -I pipeline/housing/run.py   # force re-download

Outputs: `data/processed/housing/{sources,metrics,observations,series,insights}.json` and
`data/processed/cost/{sources,metrics,observations}.json`. Code: `asking.py` (StatCan rents), `cmhc.py` (CMHC),
`cpi.py` (CPI), `mbm.py` (Market Basket Measure), `insights.py`, `common_h.py` (place -> official geography mapping).

## Sources (all downloaded with `common.fetch`, cached in `data/raw/`)

| id | what | period / release |
|---|---|---|
| `statcan-46-10-0092-01` | Asking rent *and* average paid rent (experimental Quarterly Rent Statistics), rooms, apartments and houses advertised in CMAs, paid rents for apartments | 2019-Q1 to 2026-Q2, released 2026-09-09. Paid rent (3-quarter moving average) exists for a subset of CMAs only |
| `cmhc-rms-2026` | CMHC Rental Market Survey data tables, tables 1.1.1 (vacancy) and 1.1.2 (average rent), centre workbooks and the Manitoba provincial workbook for Brandon CA on assets.cmhc-schl.gc.ca | October 2026 survey, published 2026-12-08 |
| `statcan-18-10-0004-01` | CPI monthly, 2002=100: 'Rented accommodation' and 'All-items' | to 2026-10, released 2026-11-16 |
| `statcan-11-10-0066-01` | MBM thresholds, reference family, by region and component (2023 base, current dollars) | 2025, released 2026-04-29 |
| `statcan-11-10-0104-01` | MBM total by family size (used only to verify the equivalence scale) | 2025 |

Verified choices: 46-10-0092-01 is current (not archived); 11-10-0066-01 (components, 2023 base) is the right table for
components, 11-10-0104-01 for family sizes. `REF_DATE` 2026-04 = 2026-Q2 (first month of the quarter).

## Geography joins

* StatCan rent table: join on DGUID (`2021S0503` + CMA code). Ottawa = Ontario part `2021S050535505`, Gatineau = Quebec part `2021S050524505`.
* CMHC: per-centre workbook, whole-centre row (`Ottawa CMA` = Ontario part, `Gatineau CMA` = Quebec part; Québec read from the `Québec CMA` row).
* CPI: city series where published (geo recorded as published, 2011 vintage); other places get the province, flagged `provincial_value`; Charlottetown uses "Charlottetown and Summerside" flagged `regional_value`; Gatineau uses Quebec (provincial); Ottawa uses the Ontario part.
* MBM regions: see `mbm.py` (`MBM`) and the observation notes. Named regions where they exist (Toronto, Montréal, Vancouver, Calgary, Edmonton, Winnipeg, Québec, Hamilton/Burlington, Halifax, Saskatoon, Regina, St. John's, Moncton, Saint John, Fredericton, Charlottetown, Brandon, Whitehorse, Yellowknife, Iqaluit, Ottawa-Gatineau Ontario part); otherwise the CMA population class: Kitchener-Waterloo and London -> Ontario 500,000+; Windsor, Sudbury, Thunder Bay -> Ontario 100,000-499,999; Victoria, Kelowna, Abbotsford-Mission -> BC 100,000-499,999; Sherbrooke and Gatineau -> Quebec 100,000-499,999. **Gatineau's mapping is an assumption** (StatCan lists only the Ontario part of Ottawa-Gatineau by name).

## Conventions

* Unit types: Studio = "Apartment - No bedroom"; 3 bedroom+ = "Apartment - 3 or more bedrooms"; rooms are a separate option. Houses with 2 or 3+ bedrooms have independent layers.
* StatCan `E` -> `use_with_caution`; `..` -> null + `not_available`; CMHC `d` -> `use_with_caution`, `**` -> null + `suppressed`; every CMHC reliability code is kept in the observation note.
* `rent_asking_1br_change_1y` is computed by us (latest vs 4 quarters earlier). Quality flags from both quarters carry through, including caution for comparisons involving the modelled 2025-Q2 or Q3.
* MBM metrics are annual dollars for the reference family of four (Nunavut: five). Square-root equivalence scale: cost for n persons = cost x sqrt(n/4). Verified against 11-10-0104-01 (Toronto 2025: 1 person 31,440 = 62,880 x 0.5; 2 persons 44,463; 3 persons 54,456; 5 persons 70,302 - all exact). Total = sum of components including `cost_mbm_communication` (its own component in the 2023-base MBM).
* CPI `cpi_rent_change_1y` uses the 'Rented accommodation' index for all geographies because city series exist only for that aggregate ('Rent' alone is Canada/provinces only). It is a price *change*, never a price level.

## Spot-checks against the original downloads

1. Toronto CMA, 1-bedroom apartment asking rent 2026-Q2: table 46-10-0092-01 row REF_DATE 2026-04, DGUID 2021S0503535 = 2090; observation `rent_asking_1br` = 2090.
2. CMHC October 2026 centre tables agree with Canada Table 1.0 for all 27 matched centres on total vacancy and two-bedroom rents (54 cells). Yellowknife uses its centre workbook separately.
3. CMHC two-bedroom averages in CAD per month were 2,046 in Toronto, 1,391 in Montréal and 2,419 in Vancouver.
4. The Toronto rented-accommodation CPI changed by −0.2% from October 2025 to October 2026.
5. Toronto MBM total 62,880 (2025, 2023 base, current dollars) = components 3,064 + 1,464 + 14,988 + 9,103 + 26,791 + 7,469 (=62,879, rounding) and = "4 persons" in 11-10-0104-01.

## Limitations

* Asking rents are advertised prices from online platforms (experimental); not leases; CMAs only (Charlottetown, Brandon, Whitehorse, Yellowknife, Iqaluit have none). 2025-Q2/Q3 estimates are modelled by StatCan; early-2019 estimates come from a young series, so since-2019 percentages are indicative.
* CMHC covers purpose-built rental apartments in structures of 3+ units, October each year; the pipeline has no workbook mapped for Whitehorse or Iqaluit. The map uses the latest edition. The advertised-to-stock gap uses the latest October and corresponding Q4 available in both series.
* CPI is published for only some cities; most other places carry provincial values; territorial capitals have no rented-accommodation series. Several 2025-2026 CPI sub-indexes may be revised.
* MBM regions are not CMAs; several places share a value; values are 2025 prices; the MBM is a modest-basket benchmark, not an individual's spending.
* Optional retail staples (18-10-0245-01) were not ingested in this version.

## Municipal housing profiles

Run `python3 -I pipeline/housing/municipal.py` to refresh `src/data/municipal-housing.json` for the census subdivisions listed in `src/data/municipalities.json`. The same command builds `src/data/principal-housing.json` for the principal census subdivisions in `src/data/principal-populations.json`. When comparing these data, use the municipal name and boundary even if a profile covers a wider metropolitan area. Run `python3 -I pipeline/tests/test_municipal_housing.py` offline. The refresh uses the [Statistics Canada Census Profile SDMX definitions](https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/dataflow/STC_CP/DF_CSD/1.3?references=all) for the 2021 Census housing release of September 21, 2022. Each query selects the total gender category and statistic 1. [Tofino example](https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/data/STC_CP,DF_CSD,1.3/A5.2021A00055923025.1.1470+1472+1478+1480.1?format=csv).

SDMX characteristics 1470 and 1478 give the published shares of owners and tenants spending at least 30% of before-tax income on shelter. Note 61 compares 2021 costs with positive income in 2020. Characteristics 1472 and 1480 give monthly medians in CAD for owned and rented homes including applicable services (note 65). The universe covers non-farm, non-reserve private dwellings in the 25% sample. Asking rents and budget defaults use separate sources.

The importer stops on flagged, missing or duplicate cells. The UI shows the Census long-form total non-response rate and adds a caution at 20% as an editorial threshold. Sampling uncertainty applies even at lower rates.

### Rental benchmarks on supplementary profiles

Rebuild `src/data/municipal-rents.json` with `python3 -I pipeline/housing/municipal_rents.py`. Use `NORTHWARD_REFRESH=1` to fetch fresh copies. The importer checks the selected CMHC edition, table titles, 2021 geography, bedroom headings, dates, values and quality codes before replacing the snapshot. Review any change to the expected 72 matched centres. Run `python3 -I pipeline/tests/test_municipal_rents.py` offline. With Playwright and Chromium installed, run `node scripts/check-municipal-rents.cjs` against a production preview on port 4173 or set `NORTHWARD_BROWSER_BASE`.

* [Statistics Canada 98-10-0003-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810000301) links 69 of the 112 municipal identifiers to their 2021 census metropolitan area (CMA) or census agglomeration (CA). The CMHC match uses the province, centre name and geography type. Gaspé, Sechelt and Whistler have direct municipal rows. The census DGUID identifies the census area used in the join. For Campbellton CA the New Brunswick and Quebec workbooks report different counts. The profile identifies the New Brunswick workbook and does not combine them.
* The [CMHC Rental Market Survey](https://www.cmhc-schl.gc.ca/professionals/housing-markets-data-and-research/housing-data/data-tables/rental-market/rental-market-report-data-tables) for October 2026 was published December 8. Tables 1.1.1–1.1.3 in all ten provincial workbooks provide 64 vacancy rates across all apartment sizes, 318 monthly averages across 70 centres and 72 counts of eligible units. Counts cover the survey universe, including occupied units. They cannot establish sample size or the number of available apartments. The survey covers privately initiated rental apartment buildings with at least three units. [Canada table 6.0](https://assets.cmhc-schl.gc.ca/sites/cmhc/professional/housing-markets-data-and-research/housing-data-tables/rental-market/rental-market-report-data-tables/2026/rmr-canada-2026-en.xlsx) adds 24 monthly two-bedroom averages split by tenant turnover in the previous year for 12 CMAs. Different apartments can be in each group.
* [Statistics Canada 46-10-0092-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=4610009201) provides 48 experimental Q2 2026 asking rents in those 12 CMAs. Released September 9. These monthly advertised prices cover different properties and a different period from CMHC. The profiles show each source separately. All amounts are in CAD. CMHC `d` and StatCan `E` carry cautions. CMHC `**` and StatCan `..` stay missing, including the suppressed vacancy rate in Lethbridge. Canmore's published 0.0% has a caution.
* The December 12, 2026 retrieval left 40 places without a verified match. The Cold Lake CA label in the Alberta workbook has no matching parent in 98-10-0003-01. The Yarmouth and Lunenburg municipal districts differ from the towns. No nearby centre or provincial average fills a gap. Whistler and Sechelt have fully suppressed rents and vacancies. The links for Tofino, Ucluelet, Whistler and Banff were checked separately on December 12 and require manual review. The profiles keep these rents separate from 2021 Census shelter costs and metropolitan price rankings.

Explore and Compare also show the 48 published asking rents as whole-CMA context. A matching room or apartment price can seed an editable Budget amount for that unit type. House prices stay separate. Existing leases, turnover averages and CMHC survey values never fill an asking-rent gap. The application checks the release date against the core StatCan source registry. When the central source advances, the municipal figures remain on the dated profiles but drop out of the shared tools until the editions match. Verify the release, period, CMA identifiers and flags when updating either snapshot.

### CMHC budget choice

The [rental comparison](../../docs/CITY_PLANNING.md#choose-a-rent-benchmark) adds October survey rents to a separate household scenario. Rebuild the core with `python3 -I pipeline/housing/run.py`, the supplemental extract with `python3 -I pipeline/housing/municipal_rents.py`, then run `npm run data:build`. Verify both periods before publishing. The core uses the same provincial table validation as the municipal builder for Brandon CA. It checks the province, DGUID, unique row, three table headings, 2021 boundary note, bedroom groups, current period and quality codes. A missing or ambiguous row aborts the import.

Test with `python3 -I pipeline/tests/test_municipal_rents.py`, `node scripts/check-scenarios.mjs` and `python3 scripts/check-rental-budgets.py http://localhost:4173/to-canada` against a project-path production build. Use the same script against the published site. Check release-specific expectations against the official tables at the next edition.
