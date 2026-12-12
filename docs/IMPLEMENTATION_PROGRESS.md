# Implementation progress

Resume by fetching main, checking open and merged PRs and their head SHAs and CI, then reconciling this log with the [roadmap](EXPANSION_ROADMAP.md). Entries describe the named branches until merged.

## 2026-12-12 · Baseline

- Verified [PR #32](https://github.com/dd-next/to-canada/pull/32) merged at b7c96d2. No open PRs at kickoff. The initial local checkout was behind main.
- [Audit](PLATFORM_AUDIT.md) reports 31 places, 92 indicators, 2,589 numeric values and 175 manual checks among 223 sources. These are audit counts, not a new refresh.
- Branch `expansion-roadmap`. Documentation only. Validation by diff review and comparison to the audit. No merge or deployment.
- Active worktrees from b7c96d2: `census-municipalities`, `household-expenses`, `verified-job-coverage`. Each needs review, tests and CI. Remaining stages are open.
- First geography batch: Nanaimo, Tofino, Ucluelet, Courtenay, Campbell River, Squamish, Whistler, Kamloops, Banff, Canmore, Red Deer and Lethbridge. Next verify StatCan identifiers and integrate municipal profiles without inheriting metropolitan statistics.

## 2026-12-12 · Reviewed changes

- [#33](https://github.com/dd-next/to-canada/pull/33), `expansion-roadmap`: initial documentation check passed. Update this log after each block, keeping open changes separate from main.
- [#34](https://github.com/dd-next/to-canada/pull/34), `household-expenses` 338c02a: CI passed. Rent or ownership and benchmark or itemized transport are exclusive. Users enter ownership payments and closing costs. Other fields cover healthcare, children and moving. Break-even is take-home income. Ownership inputs are shared across places. Existing StatCan MBM and rental inputs retain their own scope. Model, build and Chromium 390/1440 passed. Fixed three review findings on zero spending, required fields and preserving inactive inputs. Next verify payroll from CRA and Revenu Québec on `provincial-payroll`.
- [#35](https://github.com/dd-next/to-canada/pull/35), `municipal-profiles` a56845e: CI requested. 112 new profiles plus 31 existing, including all 12 priority municipalities and all 13 jurisdictions. The data worktree `census-municipalities` 52533dd was incorporated here. Independent review verified all 143 principal CSD counts against [StatCan 98-10-0002-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810000201). The new map and comparison layer use the 2021 Census. Supplemental markers represent points inside boundaries, not downtown locations. Corrected marker scaling, region framing, cross-page links and incomplete regeneration. Four municipal tests, model tests, build and Chromium 390/1440 passed. Raw downloads for unrelated full refresh checks are unavailable locally. Next fill gaps in local prices, wages and services. Do not infer metropolitan data from aliases.
- Active work: additional jobs feeds, health access, immigration geography, neighbourhood comparison and city matching. No merge or deployment.
