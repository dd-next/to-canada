# Monitor manual citations

The monitor checks the cited URL of manual records, fixed references without a release probe and individual Québec City profiles. The [published checks](../../public/data/freshness-checks.json) describe separate release comparisons. It reads URLs from [the source registry](../../public/data/sources.json). Manual review remains necessary even after a successful comparison. The monitor cannot confirm registration rules, program intake, fees, study requirements, data releases or availability of a linked service. The report is separate from review dates, retrieval dates and curated facts.

## Initial coverage on December 12, 2026

The initial run covered 151 manual records citing 148 distinct URLs. It collected 82 HTML and 35 PDF fingerprints across 116 distinct URLs. The 34 unavailable records included 24 with robots restrictions or unreadable robots files, six with insufficient text, three redirects and one HTTP-only citation. A repeat check exposed a rotating email-protection link on a SkilledTradesBC page. After excluding those targets, the three SkilledTradesBC fingerprints were refreshed and the exam page matched on recheck.

| Registry IDs | Fingerprinted | Unavailable |
| --- | ---: | ---: |
| Licensing and regulation (`reg-`) | 28 | 20 |
| Immigration, study and community programs (`ircc-`, `prog-`, `comm-`) | 37 | 4 |
| Other manual references | 52 | 10 |

## Run from the repository root

```sh
python3 -m pip install -r pipeline/source_watch/requirements.txt
python3 -I -m unittest discover -s pipeline/source_watch -p 'test_*.py'
python3 -I pipeline/source_watch/run.py
```

To check specific references, repeat `--source`. For example, run the following to check a licensing page and an immigration page in a separate report.

```sh
python3 -I pipeline/source_watch/run.py --source reg-bc-exams --source ircc-aip --report data/raw/example.json --strict
```

The first run compares against [the initial report](baseline.json). Subsequent runs use the last report at the same path, by default `data/raw/manual-sources.json`. The report is replaced atomically. A limited run keeps the other records and their original timestamps. A full run drops records outside the monitored set. Use one writer per report.

The command exits with code 1 if all selected pages are unavailable. With `--strict`, any result other than `unchanged` also yields code 1. Invalid input or a processing error stops the run.

## Read the report

Each entry records when the check completed in UTC. A skipped page has a check time and an error, with no new download time. The `lastGood` field records the most recent usable page fingerprint, its URL, byte count, format and observation time. `previous` holds the preceding distinct observation. These timestamps say nothing about when the publisher released the content.

| Result | Interpretation and next step |
| --- | --- |
| `baseline` | First usable fingerprint. Read the source before relying on its claims. |
| `changed` | The fingerprint, format or URL differs from the last successful observation. Inspect the cited page and each claim that depends on it. |
| `unchanged` | The comparison matched. Keep the manual review schedule. |
| `unavailable` | The page could not be checked. Both prior fingerprints and their dates are preserved. Inspect the reason and review the official source manually. |

HTML comparisons use SHA-256 over the title, whitespace-normalized text and ordered link targets in the first main element, falling back to the body. Scripts, styles, templates, SVG, noscript elements and rotating email-protection link targets are excluded. PDF links require PDF MIME type and file markers and use the SHA-256 of the entire document. A template update or a tracking link can trigger a change. Script-loaded data, changes outside the main element and new editions at unrelated URLs can go undetected. A plausible error page could pass structural checks. Duplicated citations share one observation. A referral page only covers that page, including when another site supplies the underlying rule.

## Publisher access and scheduling

Only direct HTTPS citations are requested. The monitor identifies itself with the shared pipeline user agent, checks robots.txt once per host and follows neither redirects nor challenge pages. It treats HTTP 404 or 410 on robots.txt as no published rules and skips a host on other robots errors. Up to three hosts run in parallel with one request at a time per host. The delay is at least three seconds and increases for publisher crawl delays and request rates. Unsupported time windows and long delays skip the host. A connection or read timeout on a permitted document gets one retry after the full host delay. Robots checks, HTTP errors, challenges and invalid documents are never retried. Each document is limited to 12 MB. Only fingerprints and diagnostics are retained.

The [scheduled workflow](../../.github/workflows/manual-source-watch.yml) runs on demand and on Tuesdays and Fridays. The job summary lists changes and unavailable citations. It compares against the last committed [citation report](../../public/data/manual-checks.json) and [program report](../../public/data/program-checks.json), commits the reports and publishes the exact commit with the shared Pages workflow. A successful job can include inaccessible pages. Reports are separate from the original data and the central release checks. The Sources page matches both ID and URL before displaying a comparison. No successful date is transferred to a different URL.

## Program requirement signals

The combined run checks each distinct URL only once even if it serves both reports. Use the following command to collect a local program report alone.

```sh
python3 -I pipeline/source_watch/run.py --programs-only --program-report data/raw/program-checks.json
```

The monitor takes program pages, intake sources and supporting URLs from `programs.json` and excludes Google Maps viewers. A SHA-256 hash describes the entire PDF or the normalized HTML text and links. For HTML, additional hashes cover paragraphs, list items, headings and table rows containing terms about language, work, education, employers, funds or intake. The comparison records which of those groups changed. A page edit can change more than one group. A PDF edit, a changed link or a change to other wording can have no matching group. Changes persist through unchanged and failed checks, up to 12 events per URL. The program directory's curated dates, rules and intake status are untouched. A review of the original page remains necessary.

See [Source refresh and recovery](../../docs/SOURCE_REFRESH.md) for the December 12 audit and remaining restrictions.
