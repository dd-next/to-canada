# Source refresh and recovery

## Personal Relocation Planner checks

On December 17, 2026 the [PEI draw table](https://www.princeedwardisland.ca/en/information/office-of-immigration/expression-of-interest-draws) again returned HTTP 200 with browser verification. Scheduled refreshes and manual captures both require a single year and reconciled business, labour and overall totals. The workforce RSS channel contained no draw notice. A search of the [PEI open data catalogue](https://data.princeedwardisland.ca/) in ArcGIS organization `zow9Ot3ujGSyJI3C` for immigration, invitation or expression of interest found no draw dataset. Searches for “expression of interest” with immigration, and for “Prince Edward Island” with invitations, in [Open Canada](https://open.canada.ca/data/en/dataset) also yielded no equivalent table. The 13 dated records through November 20 retain their December 8 last successful check. See [reviewed browser imports](../pipeline/updates/README.md#reviewed-browser-imports) for recovery.

The [program link monitor](../public/data/program-checks.json) covers the 69 records in the program directory, including intake, eligibility, employer and proof of funds links. The December 17 review adds the permanent rural program requirements and the Southeast Manitoba employer directory. Of 112 links checked, 78 matched, 8 established a first fingerprint, 5 changed and 21 were unavailable. Of the unavailable links, 19 had inaccessible robots files. The other two returned a verification page or insufficient text. An earlier successful employer extraction and a later failed monitor check can coexist, as happened for Altona/Rhineland. A changed fingerprint is a review signal. It cannot establish a change in program rules. On December 15, 83 URLs yielded a first fingerprint and 22 could not be checked. At least one reference was readable for 56 programs. The [access and comparison rules](../pipeline/source_watch/README.md) apply to every request. Immigration updates shows each check and its last readable copy separately from the human review date. Settlement tables still need human review before changing the calculator.

The [indicator history](../public/data/indicator-history.json) starts with 341 changed numerical cells across five weekly updates. Each batch compares the committed core `observations.json` before and after the weekly refresh with [the same comparison function](../pipeline/indicator_history.py). The commits are `af1000c`, `5a73c84`, `7bd3b3c`, `d3ec4a7` and `f0b5b51`. November 30 had no comparable changes. Published rounding can affect same-period revisions. Comparisons require the same source, geography, reference household and methodology. Missing values, new cells, independent feeds and separately maintained municipal supplements stay outside this history. Sources displays the latest 52 batches with changes.

Weekly promotion stops for duplicate cells, nonfinite values, a regressing comparable annual, quarterly or monthly period, or a fall of more than 30% in usable places for an indicator previously covering at least five. Monthly, annual and hourly CAD amounts must stay between one half and twice the previous positive figure. A movement above 20 percentage points in a covered labour, vacancy or CPI rate also triggers review. A real outlier requires review of the source, units, reporting area and parser before publishing a change. The existing snapshot, its successful update date and its history survive a rejected candidate. The refresh report identifies the failed comparison.

The [publication workflow](../.github/workflows/deploy-pages.yml) checks the public revision after every deployment, including feed-triggered builds. A fresh Chromium profile at 390 and 1440 pixels exercises a Calgary budget, navigation to Compare, browser persistence, URL privacy, planning routes, program monitoring and the source registry. The test runs after publication and does not roll back a deployment. For a local check, build with the site's base path, serve the build, install Playwright and run the same [script](../scripts/check-publication.py). Omit `--revision` on local builds without the workflow's revision file.

```sh
python3 scripts/check-publication.py http://127.0.0.1:4173/to-canada --browser /usr/bin/chromium
```

## Combined registry and weekly checks

The release adds 106 central sources to the original 234. A live check of the resulting 340 records returned 113 current editions, 16 fixed references (13 with verified release metadata) and 211 manual items. A content fingerprint is a separate signal. The [citation report](../public/data/manual-checks.json) covers 249 records across 246 distinct URLs, including manual entries, fixed editions without comparable metadata, and Quebec profiles whose PDF may change in place. Do not add those counts to the release checks.

Of the 249 citations, 116 were unchanged and 103 had a first readable baseline. The other 30 include 15 unrecognized robots files, ten unsuccessful robots requests, three explicit exclusions, one challenge or possible sign-in page and one HTTP 403. The monitor stops when permission cannot be established. An earlier Northwest Territories medical licensing request returned HTTP 504 and succeeded on retry. A dedicated parser verified the NOC elements CSV header, 44,037 rows, 516 unit groups and 2,122 employment requirement records before accepting its fingerprint. The first pass on the enlarged registry included 98-10-0403-01, now verified as a fixed edition through the release checker. The final list excludes that duplicate task.

The additional [runtime catalogue](../src/data/supplementSources.ts) contains 36 sources. Five Census income, housing and commuting records use fixed editions. Nine Statistics Canada crime tables, nine regional health records and 13 allocation or outcome records are covered by weekly checks. This brings the combined registry to 376. The [coverage check](../scripts/check-community.mjs) fails on duplicate IDs, absent sources and broken observation references.

[Seven supplementary checks](../pipeline/refresh_supplements.py) run after the core job under the Monday schedule. They cover municipal rents, MBM baskets, family services, provincial access and imaging, health regions and facilities, police reporting, and the study cap. Every group matched during the release review. The original data retrieval date stays in place on an unchanged result. The [check log](../src/data/supplement-checks.json) stores the attempt and most recent success separately. If one member of a group fails, the previous data for that whole group survive. A definition change in a dated health series or changed allocation evidence needs review. The IRCC allocation check reads the published sources without writing a new cap table. New data cannot be inferred from the previous year's allocations.

Reproduce all seven with `python3 -I pipeline/refresh_supplements.py`, or one with `--only services`. The review found a failure mode in which missing hospital rows or renamed care categories could produce false zeroes. Coverage and label checks now reject that result. The reviewer simulated 67 failures across all 12 municipalities and verified the original data bytes and last success dates. The live service check passed again. These checks supplement the more frequent employment, immigration and service feed workflows.

## Initial audit on December 12, 2026

The starting point for `source-refresh-reliability` was `40c3aab`. The counts here describe that branch before integration of new sources. Use the current [registry](../public/data/sources.json), [release checks](../public/data/freshness-checks.json), [manual comparisons](../public/data/manual-checks.json) and [statistical run report](../public/data/refresh-status.json) for later runs.

| Measure | Earlier snapshot | Branch verification |
| --- | ---: | ---: |
| Central source records | 234 | 234 |
| Supported release or evidence checks outside fixed editions | 68 | 112 |
| Fixed references | 15 | 15, including 12 with release checks |
| Sources needing manual review | 151 | 107 |
| Municipal records with a reproducible edition or content comparison | 35 | 79 |
| Extra Halifax cross-check | None in the release checker | 99 of 99 retained tracts |
| Job listings | 641 | 632 |

The previous [Actions comparison](https://github.com/dd-next/to-canada/actions/runs/48959157598) could not read 41 manual records. A fresh run against the same 151 records and 148 URLs found 109 unchanged, six changed and 36 unavailable. A second set of probes read three fixed-reference links. After adding direct municipal comparisons, the published citation report covers 145 records at 142 URLs. It contains 106 unchanged, six changed, two first observations and 31 unavailable. This set includes 35 PDFs whose publisher index is also checked, so its denominator differs from the 107 manual release classifications.

The remaining issues in that report were 23 policy-file failures or restrictions, three redirects, one HTTP-only URL, a 403 response, a 504 response, a timeout and one page with insufficient text. The Ottawa Neighbourhood Study disallows automated reads. No robots rule, authentication or browser challenge was bypassed. Eight updated regulator destinations were independently located and passed to the licensing workstream. The registry page ignores comparisons for an earlier URL.

## What each check establishes

- [Statistics Canada WDS](https://www.statcan.gc.ca/en/developers/wds/user-guide) checks require the requested product ID, a valid observation end date and a release consistent with the stored record. Ten fixed 2021 Census tables now receive metadata checks. The current vintage remains 2021.
- [CIP Canada](https://www.statcan.gc.ca/en/subjects/standard/cip/2021/index) supplied 2,119 classes. Both CSV hierarchies, their parent relationships and catalogue links were checked. The [IRCC directory](https://www.canada.ca/content/dam/ircc/documents/json/dli/dli-full-list.json) reconciled 1,415 rows against its HTML inventory. A staged Study rebuild returned 1,099 DLI numbers, 615 with listed programs, and 1,107 field rows covering 1,096 codes. A changed campus or application condition under an unchanged page date now raises a warning. Workbook checks compare the CKAN edition with the final month inside each XLSX.
- The [Québec City index](https://www.ville.quebec.qc.ca/apropos/portrait/quelques_chiffres/quartiers/index.aspx) must list the complete set of 35 neighbourhood profile codes in one edition. The index and all 35 links were verified for October 2026. Amendments at the same URL are monitored by PDF fingerprint. Importing a later edition still requires review of the geography and labels.
- [Victoria](https://www.victoria.ca/community-culture/neighbourhoods) now checks the content of three count-checked ArcGIS feature layers and two identified CSVs. Catalogue edits alone do not date the mapped data. All ten comparison areas retained the same geometry and measurements. BC Transit supplied a newer stop inventory valid December 10, 2026 through January 3, 2027. GTFS comparisons validated 2,354 Victoria, 3,920 Winnipeg and 4,222 Québec City stop IDs. Feed windows refer to the regional schedule. Local counts still follow each adapter's published geography and distance rule. A schedule does not establish frequency or accessibility.
- The [2021 Census Profile catalogue](https://www150.statcan.gc.ca/n1/en/catalogue/98-401-X2021007) lists December 15, 2022. The full tract ZIP and Census Profile service returned HTTP 403. The separate [population and dwelling table](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810001401) confirmed the exact 2021 tract codes, DGUIDs and unsuppressed population of every retained Halifax tract. For example, 2050001.00 had 4,123 residents. The other nine Census measures retain their original dates. The weekly Halifax import checks both boundary editions, the uninhabited exclusion, all retained populations and the original municipal crosswalk before refreshing services.
- Six of seven immigration feeds were readable. [PEI draws](https://www.princeedwardisland.ca/en/information/office-of-immigration/expression-of-interest-draws) returned a browser verification page with HTTP 200. The [departmental RSS feed](https://www.princeedwardisland.ca/en/department/news/1574/rss.xml) carried notices without a substitute draw table. The federal open-data catalogue search found no equivalent series. The 13 previously checked rounds through November 20 retain the December 8 success date. Challenge pages now produce a specific diagnostic.
- All 26 job sources were available and no employer board failed. Canopy Growth had 29 listings after a prior outage had retained 38. The nine absent listings had no explicit expiry date. The remaining 632 postings had unique URLs and unchanged content, apart from their check time. The [wage catalogue](https://open.canada.ca/data/en/dataset/adad580f-76b0-4502-bd05-20c125de9116) confirmed the 2026 edition. The CSV asset redirect was refused by the local proxy. No new wage retrieval date was assigned. JVWS and outlook releases matched their catalogues.
- Licensing and policy interpretations continue to require human review. A successful page fingerprint verifies readable content only. Provincial healthcare, municipal safety and the new domain supplements are independent of this core registry. See the integrated refresh script and domain documentation for their coverage.

## Scheduled operations

The [weekly workflow](../.github/workflows/refresh-data.yml) runs Monday at 10:23 UTC. Fresh downloads use a shared run ID. Victoria, Winnipeg and Halifax are checked independently using staged city files. A city with changed area identities, geometry, census cells, lost measurements or a regressing edition retains its prior bundle. The report records a partial run and preserves the previous complete-success time. A core statistical import or validation failure retains the complete prior generation. A separate check of the retained registry prevents comparisons against unpublished data. The workflow validates again after reconciling main, publishes the exact validated commit, then reports incomplete checks.

The [citation monitor](../.github/workflows/manual-source-watch.yml) runs Tuesday and Friday at 08:43 UTC. It publishes only the dated comparison report under the shared publication lock. The Sources page loads that file on demand and distinguishes the retrieval date, latest attempt, last successful release check and last readable copy. The [access rules](../pipeline/source_watch/README.md) describe rate limits and failure handling. Immigration and job feeds retain separate six-hour checks. Services and LMIA retain their independent workflows.

## Reproduction

From the repository root with Python dependencies installed, run the following commands. The first four validate existing records and parsers. The next three read publishers or refresh local files.

```sh
python3 -I -m unittest discover -s pipeline/tests -p 'test_*.py'
python3 -I -m unittest discover -s pipeline/source_watch -p 'test_*.py'
npm run data:check
npm run neighbourhoods:check
python3 -I pipeline/freshness.py --municipal-only
python3 -I pipeline/source_watch/run.py --report public/data/manual-checks.json
NORTHWARD_REFRESH=1 python3 -I pipeline/refresh.py --weekly-cities
```

The source monitor uses its own requirements file. The production preview check uses Python Playwright and takes the preview base URL and optional Chromium path.

```sh
python3 scripts/check-sources-browser.py http://127.0.0.1:4117/to-canada /usr/bin/chromium
```

The branch checks covered 320, 390, 768 and 1440 px, keyboard control, registry deep links, filtering, disclosure, missing results, overflow and console errors. Source imports were exercised independently. The two large historical taxfiler extracts were checked through WDS metadata. Their archives were not rebuilt during this audit.
