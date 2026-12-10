# Study delivery checkpoint

## Stage 0 — source audit and design brief

- Base `edbf18529abd10ae03f64b8ebdcf96c717a6ecd2`, branch `study-schools`, checkout `/workspace/northward-study`. Stage 0 travels in the stage 1 PR. Subsequent branches are `study-fields`, `study-students`, `study-costs` and `study-release`.
- Objective: establish which official IRCC and Statistics Canada sources can be reproduced, their scope, latest periods, licences, geography and limitations. Record evidence and publication decisions in `docs/STUDY.md`.
- Implementer owns `docs/STUDY.md`. The lead owns the checkpoint, source-access fallback, shared integration files, version control and releases. Reviewers inspect independently and return findings to the lead.
- Definition of done: verified titles, URLs, dimensions, dates and licences or an explicit retrieval gap; metric IDs, linking rules, routes, privacy rules, caveats and dependencies recorded. An independent reviewer checks facts against official bytes and rejects unsupported or archival substitutions. Record the verdict in `docs/study/review-stage-0.md`.
- Preflight: clean checkout from the remote main tip, `npm ci --ignore-scripts` and Python requirements installed. All 23 validation commands and the production build passed on the base. The local shared fetcher read the IRCC DLI landing page, fee page, CKAN package and StatCan tuition page successfully. The DLI HTML declares a JSON table source for the all-school and PGWP tabs. No fallback workflow was necessary for these requests.
- The implementer delivered the source audit. It includes direct official source links, workbook and census layout, policy notes and five source checks. A dated catalogue shortcut for the CIP structure returned 404; the classification publisher's linked CSV was read instead.
- First review of `d1fdc54` reproduced all five published spot checks, passed the full validation suite and tested Chromium at both widths. Verdict FAIL, three Major findings recorded in `review-stage-0.md`. Next: the original implementer corrects the wording; the original reviewer rechecks it before stage 1.
