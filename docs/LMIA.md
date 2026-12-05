# Historical positive LMIA employer data

The LMIA History page uses local, validated releases from Employment and Social
Development Canada (ESDC), under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).
Official catalogue: [Temporary Foreign Worker Program: Positive LMIA Employers List](https://open.canada.ca/data/en/dataset/90fed587-1364-4f33-a9ee-208181dc0b97).

## Current published snapshot

[Committed metadata](../public/data/lmia/metadata.json) is the source of truth
for published counts, reporting coverage, source status and check timestamps.

<!-- lmia:summary:start -->
The committed snapshot contains **448,552 published records** across
**40 non-overlapping reporting periods**, covering **20 June 2014–30 June 2026**.

- Dataset status (`status`): `ok`.
- Reported coverage gaps (`coverage.gaps`): **0**; recorded source errors (`errors`): **0**.
- Selected resources (`resources.length`): **40**; catalogue resources (`catalogue.resourceCount`): **80**, including alternatives.
- Last successful source check (`lastSuccessfulCheckAt`): `2026-12-03T10:42:46+00:00`.
- Last content update (`lastSuccessfulUpdateAt`): `2026-11-11T16:39:16+00:00`.
<!-- lmia:summary:end -->

The check date and content-update date have different meanings; reading or
editing this documentation does not establish a new successful source check.
Coverage describes the reporting intervals represented in the committed
snapshot. An `ok` status and no reported gaps do not establish that the
publisher's list includes every Canadian employer or every LMIA decision.
ESDC excludes personal names and cautions that employer names may contain errors.

The row count includes explicit unnamed-employer records such as `(blank)`.
It is not a count of unique employers, approved LMIAs, approved positions,
work permits, arrivals or current vacancies. Missing or suppressed counts
remain unknown; names and addresses are not merged into inferred legal entities.

## Catalogue recovery and verification

The official catalogue recovered on 7 November 2026 UTC. Selected resources,
excluded language/format alternatives and reporting periods are recorded in the
metadata. A catalogue listing alone does not establish that every source file
has been parsed successfully.

During recovery on 7 November, the first canonical refresh validated 261,651
records across 28 periods. Those figures describe an intermediate snapshot,
not the current published totals above. The remaining releases exposed French
`Remarques:` footers, undefined legacy Windows-1252 bytes and explicit `(blank)`
employer markers. The parser keeps the notes, preserves undefined bytes
reversibly with an encoding audit,
and includes unnamed rows and their approval counts without inferring an
employer identity. The UI shows unresolved characters as visible hexadecimal
escapes and separates unnamed records from known name/location totals.
Exact French publisher labels for the Northwest Territories and head offices
outside Canada retain their original text and mapped geography. Unrecognised
future labels remain distinct from missing geography. Shortened occupation
codes are padded only when an explicit NOC edition establishes their width.

For an independent check of the current sources before publication, dispatch
the **Validate application and data contracts** workflow on the selected ref
with `check_lmia_sources=true`. This optional job uses read-only repository
permissions, refreshes only its isolated checkout, and retains source bytes and
validation evidence as a seven-day Actions artifact. It never commits or
deploys. Ordinary pull-request checks continue to use offline fixtures.

## Historical initial import and source outage (7 November 2026)

The initial snapshot was **partial**: 12,823 published rows covering
**1 April–30 September 2021**, split into two non-overlapping releases.
This section records the initial import, not the current coverage:

| Period | Rows | Known approved positions | NOC version | Official source |
| --- | ---: | ---: | --- | --- |
| 2021 Q2 | 8,168 | 21,813 | 2011 | [ESDC workbook](https://www.esdc.gc.ca/ouvert-open/bca-seb/imt-lmi/TFWP_2021Q2_Positive_EN.xlsx) |
| 2021 Q3 | 4,655 | 13,193 | 2011 | [ESDC workbook](https://www.esdc.gc.ca/ouvert-open/bca-seb/ae-ei/TFWP_2021Q3_Positive_EN.xlsx) |

These two workbooks published approved **positions**, not approved LMIA counts;
the latter were unknown in the initial import. All provinces and territories
and the publisher's separate head-office-outside-Canada category occurred in
these files. Names and addresses are preserved with whitespace cleanup; we do
not infer current vacancies or combine similarly named legal entities.

During the initial import on 7 November 2026 UTC, the official catalogue/API,
its JSON/XML alternatives and `open.canada.ca` resource downloads returned
HTTP 503 connection timeouts.
An independent web fetch also timed out. The two workbooks above remained
accessible on ESDC's official host. Their headings, row counts, content hashes,
notes and reporting periods were verified against the downloaded bytes.

[LMIA Watch's resource manifest](https://lmiawatch.ca/downloads/esdc_resources.csv)
was used **only to discover official download URLs and catalogue identifiers**.
None of its employer data or aggregates were imported. At that stage, its list
contained 40 positive-release references spanning 20 June 2014–30 June 2026,
of which 38 were unavailable to the initial import. That secondary list did
**not** establish the official catalogue's completeness. The initial page
showed missing intervals, failed resources and the separate discovery attribution.
The complete-series `lastSuccessfulCheckAt` was `null` in that partial snapshot;
successful official per-resource retrieval dates were preserved. Current
coverage and successful-check timestamps are reported above.

`pipeline/lmia/SOURCE_ACCESS.json` records the initial endpoint failures, exact
official URLs, initial retrieval timestamps, workbook headings and SHA-256 values.
The bounded URL-discovery fallback is `pipeline/lmia/discovery-bootstrap.json`.
It is only used while the official catalogue is unavailable and no previously
verified full catalogue has been published. A recovered official catalogue
automatically replaces this discovery-only basis on the next refresh. Missing
or substantially reduced historical coverage requires review rather than
erasing previous releases.

## Refresh and recovery

```bash
python3 -I pipeline/lmia/run.py
python3 -I pipeline/lmia/run.py --force  # re-download known selected resources
python3 -I pipeline/lmia/check.py
python3 -I -m unittest discover -s pipeline/lmia -p 'test_*.py'
node scripts/check-lmia.mjs --snapshot
```

Install `pipeline/requirements.txt` first (`requests`, `openpyxl` and `xlrd` are
used here). The repository's weekly/manual LMIA workflow runs this same path.
`NORTHWARD_RUN_URL` links metadata to the operational Actions run.

The runner acquires `data/raw/.publication.lock` **before** reading prior
published data. Metadata is checked on each run. A resource is re-downloaded
when its publisher revision changes; unchanged resources reuse validated local
partitions. Parser-version changes can reprocess cached bytes without claiming
a fresh source retrieval. `--force` explicitly rechecks bytes. Downloads use
the shared fetch cache, verified TLS, two bounded attempts, and serial requests.
A host circuit breaker stops subsequent downloads after repeated connection
failures; unattempted resources are labelled accordingly, not reported as
successful checks.

Complete output is staged and validated, then atomically exchanged with the
previous directory. A failed resource retains its prior valid rows and actual
source revision/hash/retrieval time. Other resources can update independently.
The last verified canonical catalogue is retained in `catalogue.json` with its
original retrieval provenance and package digest. During an API outage the
pipeline can continue processing that verified release list. It reports cached
catalogue status, preserves the actual catalogue check date and complete-check
clock, and warns that newer or revised releases may be missing. A malformed or
corrupt cache is rejected; secondary discovery lists cannot become verified
catalogue caches. Recovery replaces the cache only after validation under the
publication lock.
An annual-to-quarterly replacement is all-or-nothing when any replacement
fails, preventing an annual file from overlapping newly loaded quarters. An
empty, malformed or suspiciously incomplete catalogue cannot remove historical
coverage; a resource losing more than 25% of previous rows is retained for
review. This conservative threshold is a safety stop, not evidence of completeness.

Exit 0 means a complete successful check; exit 2 means a source failure or
partial coverage was recorded. A partial check can publish real newly verified
resources without claiming complete history. A no-change refresh advances only
appropriate check/attempt times. Content-update time changes only when a
published partition's content changes.

## Selection and normalization

- All catalogue CSV/XLS/XLSX resources with recognised reporting periods are
  considered. Documentation, unknown layouts and unknown periods are explicitly
  excluded or failed, with reasons. The previous valid snapshot is retained.
- Same-period English/French copies and alternative formats are deduplicated.
  An explicitly newer `last_modified` revision wins; English, then CSV/XLSX/XLS,
  break ties. Creation time alone is not interpreted as a content revision.
- A weighted interval selection maximises covered days, then finer periods.
  A full annual release is retained when only one overlapping quarter exists;
  four complete quarters can replace the annual release. Selected periods
  never overlap. Publisher revisions and excluded alternatives remain visible.
- CSV decoding supports UTF-8, UTF-16 and Windows-1252. XLS and XLSX readers use
  the file signature, not an assumed extension. A workbook containing multiple
  employer tables fails for explicit review rather than double counting them.
- Province section headers, repeated table headers and grouped blank cells are
  recognised. A new employer/province/stream cannot inherit an unrelated prior
  address. Explicit unnamed-employer markers such as `(blank)` are retained;
  missing identity without such a marker or unknown data rows fail the resource.
- Unknown province labels are preserved verbatim with a null mapped code.
  Head offices outside Canada are a distinct publisher category, never assigned
  to a Canadian province using an address guess.
- Notes and aggregate Total/Other employers rows are retained in per-resource
  audits. They are excluded from named-employer rows to avoid double counting.
  Suppressed/missing numeric cells stay `null`, never zero. Columns explicitly
  labelled *requested* counts are retained in audits and are not relabelled as
  approved counts.
- Occupation codes keep leading zeroes. NOC versions stated in headings are
  preserved, including `(NOC) 2011`; five-digit codes identify NOC 2021.
  Unspecified four-digit versions remain explicitly unspecified. Combined
  occupation code/title and separate code/title layouts are supported.
- Employer/location keys hash the exact cleaned name, address and publisher
  province label. They support exact-spelling history only. Search normalization
  never proves that different names or locations are one legal entity.

### Audited corrections to retained tuples

During recovery on 7 November 2026, when the official download host became
unavailable again, two corrections were recoverable from source fields already
preserved in validated partitions:
4,820 exact French geography labels and 1,572 shortened 2016 occupation codes
whose original source audit explicitly declares NOC 2011. The maintenance
command validates each existing record and location identity before changing
those fields. It keeps original row order and duplicate observations.

```bash
python3 -I pipeline/lmia/reprocess.py --check  # stage and validate; do not publish
python3 -I pipeline/lmia/reprocess.py          # locked, atomic normalization
```

The applied correction affected 6,335 records across 22 periods; 57 records needed
both changes. All 261,651 records in that intermediate snapshot, approval counts,
names, addresses, original province labels, location identities and resource
metadata were preserved. Occupation corrections changed 1,572 record IDs to the
parser's correct ordered identity; location-history IDs remained stable. An
independent before/after audit is under
`dev/validation/services-immigration/normalization/`.

Each application writes an immutable `normalization-audits/` record with input
and output partition hashes, published row indexes, correction samples and
unchanged source provenance. Snapshot validation checks the audit reference and
hash; ordinary publication preserves it. Actual content changes advance the
content timestamp. Source check/attempt dates, errors, coverage gaps and partial
status remain unchanged. A second run is an exact byte no-op.

This is a narrow migration of preserved fields, without a source re-fetch or a
full raw-parser replay. At the time of the migration, the original resource
`transformVersion` stayed at 1 so a later refresh would still attempt the current
parser when sources recovered. This describes the historical migration;
current transform versions are recorded per resource in the metadata.
Unknown editions, unexpected identities and unsupported versions are refused.

ESDC's source notes state that personal names are excluded, employers' names
can have entry/spelling errors, and approved positions do not equal work
permits or actual arrivals. PR-only LMIA reporting changed in February 2018.
These limitations remain in the source audits and are not corrected by inference.

## Local data contract

`public/data/lmia/metadata.json` contains dataset/licence attribution, successful
and failed check times, coverage/gaps, non-overlapping periods, resource
provenance/status, excluded alternatives, filters and optional catalogue
discovery status. A period's `indexPath` points to a local
`lmia/periods/<period-id>.json` partition.

Each partition is `{schemaVersion,resourceId,periodId,columns,rows}`. The fixed
column sequence is:

```text
id, employer, address, province, provinceLabel, stream, occupationCode,
occupationTitle, nocVersion, approvedLmias, approvedPositions,
employerLocationId, incorporation
```

Rows are tuples to avoid repeating property names in large payloads. Partitions
contain all data needed for complete selected-period filters and totals; no
server pagination is used. The UI defaults to the latest available period and
loads every selected partition before reporting all-period totals or location
history. Other pages never load LMIA history. Audit files preserve source notes,
aggregate rows, parsing counts, declared NOC version and any requested counts.

`validate_directory(Path)` checks partition shape, IDs, source provenance,
nonnegative/unknown counts, NOC/code compatibility, period non-overlap and
coverage totals. The lead integration registers `lmia/` as a standalone feed in
both statistical build and promotion paths.

## Validation evidence

### Documentation consistency

The current-snapshot blocks labelled `lmia:summary:start` and
`lmia:summary:end` in this file and `README.md` are generated from
`public/data/lmia/metadata.json`:

```bash
npm run lmia:docs:check   # read-only; exits nonzero if either summary is stale
npm run lmia:docs:update  # rewrite only the two current-snapshot blocks
```

The check is offline and needs only Node; it does not fetch sources or replace
partition validation. It compares counts, coverage dates and, in this file,
status, gaps, errors, resource counts and successful-check/content-update
timestamps. Missing or duplicated markers fail explicitly. Historical counts
outside the blocks remain unchanged.

Ordinary PR validation runs the read-only check. The LMIA refresh workflow
updates both blocks after validating the feed, commits them with the data and
checks consistency again after rebasing. The optional live-source validation
job remains independent because it refreshes an isolated checkout without
publishing its result. After a manual refresh, run the updater and review both
documentation diffs together with the metadata changes.

### Ingestion and UI checks

The offline regression suite covers annual/half-year/quarterly periods;
bilingual, format and revision deduplication; overlap selection; CSV/XLS/XLSX;
province sections; grouped cells; source notes/totals; missing/suppressed and
requested counts; separate occupation fields; parenthesized NOC headings;
initial import, no-change check, revisions, suspicious truncation, catalogue
failure and partial-resource retention; conservative identities; and the
discovery fallback's explicitly unsuccessful catalogue check.

The initial two real workbooks were independently checked against their
published rows: Q2 had 8,168 records and 21,813 positions; Q3 had 4,655 records
and 13,193 positions. That initial verification covered 12,823 records across
two partitions. For the current snapshot, the committed UI contract validator
checks every published row across all periods listed in the metadata and
compares the row and period totals with `coverage.rowCount` and
`coverage.periodCount`, respectively.
The optional live-source validation job checks the recovered catalogue and
selected official releases; a complete check requires all selected releases
to pass, not only the original two workbooks.

The CanQuery project was inspected as an implementation reference. No code
was reused, so no CanQuery code is incorporated or presented as a data source.
