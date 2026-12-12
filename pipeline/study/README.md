# Study data pipeline

Run these commands from the repository root with the project’s Python requirements
installed. `run.py` reads official sources through the shared fetcher and builds
`data/processed/study/`. The application build merges four shared domain files
and publishes eleven Study detail files. The source audit lists the official URLs,
editions, reported gaps and examples that can be repeated against the originals.
[Source audit](../../docs/STUDY.md) · [Output fields and flags](../../docs/DATA_CONTRACT.md#study)

## Refresh and verify

```sh
npm run study:refresh
npm run study:check
python3 -I -m unittest discover -s pipeline/study -p 'test_*.py'
```

`study:refresh` rebuilds Study, checks its publisher releases and runs the app
data build. The routine refresh reuses the verified national 2021 Census slice
and its source records. To replace that slice or fill a fresh original-source
cache, use the explicit Census command. It streams the 22.5 GB CSV inside the
1.85 GB official archive. The same explicit refresh also streams the [98-10-0403-01 archive](https://www150.statcan.gc.ca/n1/tbl/csv/98100403-eng.zip)
for the four-digit CIP cross-tabulation. Both static Census files must be present for a scheduled refresh.

The 31-place core observation contract is unchanged. The same geography resolver indexes all 143 independent areas before matching. `municipal.json` holds five supplemental observations per additional municipality. The supplemental permit series use the `municipal.points` dictionary in `permits.json` to avoid repeating ranges. The numeric monthly and rolling entries in `municipal.byPlace` refer to dictionary positions. Index zero means no window. A published zero has its own point. The browser expands only the selected series.

With Chromium and Playwright installed, run `CHROMIUM_PATH=/usr/bin/chromium node scripts/check-study-expansion.cjs` against the production preview on port 4173. Set `NORTHWARD_BROWSER_BASE` to use a different preview.

```sh
npm run study:refresh:census
npm run study:check -- --sources
```

The ordinary Study check is offline. It reconciles the catalogue, metrics,
source IDs, fields, place bounds, rates, crosswalks and applicant-cost inputs.
`--sources` additionally requires the original downloads in `data/raw/`. It
compares IRCC rows and permit workbooks, selected original Census counts and
confidence limits, every retained tuition observation, sampled graduate counts
and medians, and the guide’s degree restrictions. A missing archive fails this
check. The fixtures in this directory exercise parser and failure cases.

Use the staged publication path to refresh Study in production.

```sh
NORTHWARD_REFRESH=1 npm run data:refresh -- --domains study
```

The weekly statistics workflow runs this domain with the others on Mondays at
10:23 UTC. It copies the previous complete generation into staging, fetches the
current sources, builds and validates the app, then promotes the processed and
public data under the publication lock. A forced refresh needs the committed
Census slice and its source records in staging. If either is missing or invalid,
rebuild it explicitly and verify the result before retrying. The staged path
preserves the independent Jobs, immigration updates, Services and LMIA feeds.
[Weekly workflow](../../.github/workflows/refresh-data.yml)

## Review a changed source

| Input | How to update it |
| --- | --- |
| DLI list and campus geography | `dli.py` reads the two IRCC tabs, their declared common JSON and the independent HTML row inventory. Reconcile complete row identities, program text and program links. `matching.py` resolves province/city to a 2021 CSD, then the covered CMA/CA or provincial part. Review an exceptional locality against the geographic name and boundary before changing `aliases.json`. Record the province, CSD and reason. The match report preserves unresolved, ambiguous and verified outside-area cities. |
| IRCC fields and CIP Canada 2021 | `fields.py` retains all five IRCC columns and reads the standard’s official class-to-subseries-to-series parents. `fixtures/field-memberships.json` pins a reviewed edition’s category/code pairs. A newer edition can add pairs to the validated inventory. For a genuine removal or change of category, independently recount the full official table, update its edition, verification date and exact pairs, then rerun the parser tests and refresh. |
| Census occupations | `occupation_fields.py` reads 98-10-0447-01, the CIP structure and its official alternative primary grouping. Confirm the NOC inventory and documented aggregate exclusions, field memberships, all-fields denominators and the adjacent credential/symbol columns before rebuilding the slice. Keep `00018` and the split members of CIP 30 tied to the Census metadata. |
| IRCC permit workbooks | Select the current English administrative-DLI, institution-type and intended-destination resources from the CKAN package. Check the written title and final month, original headings, rounding/suppression footnotes, national totals and geographic scope. `permits.py` reconciles the two school inventories and uses the administrative file for volumes. For a name or footprint change, check the DLI number, province, directory rows and official institutional evidence. Put the reviewed match, reason and evidence URL in `permit-joins.json`. Retain unverified names and volumes in the match report. |
| Tuition and graduate outcomes | `tuition.py` and `outcomes.py` read metadata, footnotes and complete WDS archives for 37-10-0045/0005/0006 and 37-10-0281/0279. Confirm academic years and preliminary flags, cohort/earnings years, price basis, dimensions, counts and medians. Follow survey 3123 to the current TLAC guide, compare Appendix A and level-specific instructions against CIP classes, and review overlaps or missing mappings in `match-report.json`. Graduate fields use the official alternative hierarchy and professional-degree footnote. Add a source excerpt and a focused check for a changed rule. |
| Policy and applicant costs | Re-read all seven IRCC pages in `records.json`. Confirm the supporting quotes, effective wording and each page’s modification date before updating `reviewedOn`, source editions or claims. The review date sets the 90-day due date. `applicant_costs.py` reads the fee table, biometrics referral, applicable family-size schedule and work-hours text. A changed or overdue fee/funds reference is partial. The Quebec reference has `referralUpdated` and `referralRetrievedAt` for the verified IRCC page. Its linked MIFI schedule returned HTTP 405 on December 10, 2026. The provincial amount, `sourceUpdated` and `retrievedAt` for that target are unknown. |

The school and student pages use the publication’s source dates. Each workbook
source has a catalogue modification time and latest month. Each cost table has
its own release time. The Canadian Census, standard CIP and alternative CIP
are fixed vintages. Manual policy and guide checks remain separate from
automated comparisons. To run just the Study publisher checks, use
`npm run data:freshness -- --study-only --strict`. It exits 1 for a newer
edition and 2 for an unknown or failed check. Read the recorded status for
sources requiring manual review.

## Recover a failed refresh

Read `public/data/refresh-status.json` for the failed step. Each entry in
`errors[].sourceFailures` names the affected official source, its canonical
URL and a reason, including an HTTP code when the source returned one.
An inconsistency between two official inputs can name both. Local configuration
and validation errors are reported against the build step. Find the relevant
source IDs in `freshness-checks.json` and `sources.json`. Compare the original URL, latest period, source
edition and raw-cache receipt. The shared fetcher keeps the previous bytes and
retrieval metadata when a requested download fails. A source or validation
failure during the staged build retains the last valid statistics. The refresh
rechecks publisher availability against the retained source records, and the
failure report preserves the incident even if a later probe succeeds. A
publisher-check-only error is reported independently of the data build.

For an unavailable source, retry the official URL when service returns. For a
changed table or evidence page, reconcile the new source and update the relevant
parser, reviewed evidence and fixtures above. Rebuild in a development
checkout, run the offline and original-source checks, and rerun the staged
publication. Review the match report, publisher checks and the run’s final
status. The previous generation remains the published reference until the new
source data pass validation.
