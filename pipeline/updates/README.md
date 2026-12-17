# Immigration updates

Run from the repository root with the existing Python requirements installed:

```sh
python3 -I pipeline/updates/run.py
python3 -I pipeline/updates/check.py
python3 -I -m unittest discover -s pipeline/updates -p 'test_*.py'
```

`run.py` checks the official federal and provincial sources below and atomically replaces
`public/data/updates.json` after validation. It does not download statistical
tables, regenerate city data or call an LLM. By default, exit `0` means every source check
succeeded and `2` means at least one source failed. Existing records from a failed
source remain byte-for-byte equivalent, including their last successful record
check time. The source status records the unsuccessful attempt and its error.

## Sources and coverage

- [IRCC RSS directory](https://www.canada.ca/en/immigration-refugees-citizenship/news/rss.html):
  discover the official `api.io.canada.ca` newsroom endpoint. Its JSON format
  exposes `publishedDate`; Atom exposes only `updated`, which must not be
  presented as a verified publication date. Ingest the publisher's most recent
  50 records and original teasers. News releases, backgrounders, statements and
  media advisories may be separate publications with similar titles. Read the
  same endpoint's Atom category to preserve those official subtypes explicitly.
- Program delivery updates come from the official JSON that powers the table on
  Canada.ca. Ingestion uses the source's ISO date in `dataOrder` and maps known
  category codes to topics. Initial ingestion covers the current year and two
  prior years. Each entry shows the publisher's title and a direct link.
  [Program delivery updates](https://www.canada.ca/en/immigration-refugees-citizenship/corporate/publications-manuals/operational-bulletins-manuals.html)
  · [Official JSON](https://www.canada.ca/content/dam/ircc/documents/json/pdi/pdu-en.json)
- The Express Entry table on Canada.ca identifies its English JSON endpoint.
  The pipeline retains each round's exact category or program label, date,
  invitation count, CRS cutoff and published tie-breaking rule. Round numbers
  such as `91a` and `91b` are distinct even when the dates coincide. The
  `ircc-express-entry` source in `updates.json` reports the archive's coverage
  and last successful check.
  [Express Entry rounds](https://www.canada.ca/en/immigration-refugees-citizenship/corporate/mandate/policies-operational-instructions-agreements/ministerial-instructions/express-entry-rounds.html)
  · [Official JSON](https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_en.json)

### Provincial sources

- Nova Scotia’s [Program Updates](https://liveinnovascotia.com/taxonomy/term/3) links to the
  [official RSS channel](https://liveinnovascotia.com/taxonomy/term/3/feed). Use each notice’s
  title, article URL and RSS `pubDate`. The publisher supplies a rolling window of notices.
  The date in a headline can refer to a future policy change.
- [PEI Expression of Interest Draws](https://www.princeedwardisland.ca/en/information/office-of-immigration/expression-of-interest-draws)
  lists actual invitation dates, business and labour/Express Entry counts, round totals
  and an optional business point threshold. Read the dated rows in the results table and
  reconcile the business, labour and overall totals before accepting a single reporting year. An inconsistent year heading, missing total or incomplete history fails only this source. The annual summary is excluded from the draw list. Selection text can span multiple rows and remains on the source
  page. An HTML challenge or a table without recognised headings fails the check even with HTTP 200.
- The [PEI government’s RSS directory](https://www.princeedwardisland.ca/en/news/rss-feeds) lists the
  [Workforce and Advanced Learning feed](https://www.princeedwardisland.ca/en/department/news/1574/rss.xml).
  Select notices by explicit immigration terms in their titles. The expressions in `provincial_rss.py`
  cover topics such as foreign workers, provincial nominees and study permits. This misses stories
  whose immigration angle appears only in the body, as well as items that left the feed before
  collection. A valid nonempty channel with no matching titles completes successfully.
  News and EOI draws have independent statuses.
- [Newfoundland and Labrador ITA updates](https://www.gov.nl.ca/immigration/invitations-to-apply-updates/)
  lists the issue date, total invitations and the province’s program breakdown. Read each dated
  row and retain the notes, including rounds where only one program is named.

The initial PEI draw history was imported on 2026-12-08 from the results displayed
on the official English page: 13 dated rows and 1,791 invitations. The import preserved
the actual draw dates, business counts, labour counts and totals. The following direct
HTTP check returned a verification page and was recorded as failed. Scheduled checks use
the live publisher table and retain this history during an outage.

Both invitation tables link all rounds to one official page. Each round uses the source ID
and ISO issue date as its persistent identity. Counts or notes corrected for the same date
update the existing record. Two conflicting rows for the same date fail the source check.
For these records `publishedAt` holds the date invitations were issued and the UI labels it
accordingly. A separate posting time is unavailable. The filtered departmental RSS and
tables cover only the publications described above.

The three-source snapshot dated 2026-12-08 02:16 UTC has 946 retained IRCC records
(65 newsroom, 423 program delivery and 458 Express Entry). First refresh validates that
schema v1 snapshot, merges its records and writes schema v2 with seven source statuses.
Each new source starts its own history at first discovery. A first-check failure appears
with zero records and a null last successful check. Previously seen records stay in the
snapshot when a publisher shortens an index or rolls to a new year.

## Reviewed browser imports

If PEI requests verification, leave the scheduled failure visible. An operator with ordinary access can save the complete English page as HTML in `data/raw/pei.html`. Keep the actual visit time with its UTC offset. The file must contain the original canonical or Open Graph URL, page heading, full dated rows and matching business, labour and invitation totals for a single year. An excerpt, a screenshot, an RSS summary or an interstitial cannot substitute for a complete draw table.

Run the preview with the actual visit time. Compare any additions and corrections against the official table, including the year, dates, amounts and selection context. After review, repeat the command with the exact SHA-256 printed by the preview.

```sh
python3 -I pipeline/updates/import_pei.py data/raw/pei.html --captured-at "$VISITED_AT"
python3 -I pipeline/updates/import_pei.py data/raw/pei.html --captured-at "$VISITED_AT" --apply "$REVIEWED_SHA256"
python3 -I pipeline/updates/check.py
```

The digest identifies the reviewed bytes and cannot authenticate a website by itself. Keep the original file private for review. Commit only the resulting feed through normal review. The importer checks the capture time against prior evidence and the system clock. A table that omits a previously retained round in the latest reporting year, contains duplicate dates or includes future draws is rejected. Year changes retain earlier years. The feed keeps an independent receipt with the capture time, digest and row count. A successful manual import leaves the automated attempt, its error and its last successful check untouched. Each subsequent automatic check retains the latest manual receipt.

## Identity, updates and dates

IRCC news, PDU entries and provincial RSS notices use the canonical official URL for
identity. Federal Express Entry draws use the official round number. The hash covers meaningful ingested fields, not the
HTML header/footer, a check timestamp or unrelated pool-distribution fields.
Repeated processing preserves `firstSeenAt`; changed fields update the existing
record. `contentChangedAt` is the time this pipeline observed a changed record,
distinct from an optional publisher-supplied `updatedAt`. Publication dates,
first discovery, record checks and source checks are kept separately.

Only fields present in the official feed/index/structured draw record are
ingested. Full article-body revisions that do not change those fields are not
detected; readers should follow the official link. No effective date, affected
audience, personalized recommendation or legal implication is inferred from a
headline. Program links require an explicit program name. PDU audience comes
from the source's description of the index as guidance for IRCC staff and
stakeholders. Draw categories remain separate; there is no combined cutoff trend.

## Scheduling and recovery

`.github/workflows/refresh-ircc-updates.yml` runs at minute 17 every six hours UTC
and supports a manual trigger. Changes to the runner, adapters or workflow on
`main` also run a live check. Changes only to the snapshot or tests do not trigger
this check. It shares the `northward-data-publication`
concurrency group with the weekly statistical refresh. It commits the validated
feed/source-status file and passes that exact commit SHA to the existing Pages
workflow. With `--warn-on-source-failure`, each unavailable or rejected feed
produces a GitHub Actions warning and a summary with the retained count and last
successful check. The next scheduled run retries every source. Even during a
complete outage, previously validated entries remain available with their original
dates. The workflow still fails on unexpected runner errors, invalid snapshots,
failed tests, Git errors or deployment failures.

Local runs also share `data/raw/.publication.lock` with statistical publication
and standalone app-data builds. The updates runner acquires it before reading the previous feed
and keeps it through the final write, so a simultaneous directory exchange or
another feed refresh cannot overwrite newly published records.

Inspect the source error in `public/data/updates.json` and the workflow log. Fix
access or a changed source parser, rerun the focused parser tests, then manually
rerun the workflow. Do not erase existing entries or advance the last successful
check timestamp to recover from an error. The interface marks failed sources and
checks older than 24 hours, and exposes actual coverage and last-success times.
