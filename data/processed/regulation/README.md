# Regulated professions (stage 3)

Built by `python3 -I pipeline/regulation/run.py` from the hand-curated, citation-carrying
`pipeline/regulation/records.json`. `--verify` fetches every source URL (honest user agent, cached) and
marks sources whose pages refused automated access as `partial`. Nothing is scraped from Job Bank.

`regulation.json`: `records` keyed by (`noc`, `jurisdiction`, optional `variant`), the `occupations` index
(with group labels and researched/not-researched jurisdictions) and the label lists below.
`sources.json`: SourceRecords for each official page used.

## `status`
| value | meaning |
|---|---|
| regulated | An official page says a licence, registration, certificate, classification or mandatory training applies. |
| varies | Rules depend on role or employer, or only part of the work or workforce is covered. |
| not_regulated | An official source says there is no requirement (none recorded yet). |
| unknown | Not confirmed from an official page we could read; `notes` says why. |

## `requirement`
| value | label | meaning |
|---|---|---|
| licence | Licence | A regulator must grant a licence before you may practise or use the protected title. |
| registration | Registration | You must be registered with the profession's regulator (college or order). |
| certification | Certification | A government or regulator-issued certificate is required for this work. |
| classification | Classification | A government classification level (for example child care staff levels) is required or counted toward staffing rules. |
| qualification | Qualification rule | The employer must meet staffing rules on qualified staff; individual workers may not need a personal certificate. |
| compulsory_trade | Compulsory trade | The province restricts who can perform specified work in this trade. |
| mandatory_training | Mandatory training | A specific approved training course must be completed to do this work. The deadline (for example before the first shift, or within a set time after starting) differs by province and is stated in each record. |
| title_protection | Protected title | Only registered members may use the title; the work itself may not be restricted. |
| none | None | No requirement, stated by an official source. |

`requirement` is null when status is `unknown`.

## Limits
Groups: engineers (12 NOCs + software engineers 21231), early childhood educators (42202), cannabis retail workers
(64100, variant `cannabis-retail-store-worker`), behaviour analysts (41301 assumed, variant `behaviour-analyst`; Ontario only).
The 16 additional trade variants cover seven BC and fourteen Alberta entries across 16 distinct NOC groups.
The trade label limits each mapping. Alberta lists Electrician, which we map conservatively to construction electricians.
BC estimates come from the compulsory trade pathway. Its processing time differs from general challenge guidance.
The Alberta fees apply to the Trades Qualifier Work Experience program. Six entries include practical exam fees.
Confirm trade-specific hours, other permits, individual eligibility and total costs with the regulator.
Pages that refused automated access (HTTP 403) are recorded in `sources.json` and never worked around. Facts that could
only be seen in search-engine snippets are not recorded as regulated. Reference only; always confirm with the regulator.

## Published and refreshed
`build_app_data.py` publishes `public/data/regulation.json` (adds `generatedAt`) and merges `sources.json` (ids `reg-*`).
`pipeline/refresh.py` runs the regulation builder (offline) with the other domains. `pipeline/freshness.py` reports records read more than
180 days ago as "Review due" (status `manual_update_required`, never `current`). Re-read pages with `python3 -I pipeline/regulation/run.py --verify`
(checks every source URL answers), then update `records.json` by hand. Set `retrievedAt` on each reviewed source and advance the snapshot
`asOf` date. Keep `defaultChecked` unchanged for older sources without a per-source date.
