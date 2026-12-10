# Stage 0 source audit review

First pass over `edbf185..d1fdc54`: **FAIL**, three Major findings. No Blocker, Minor or Nit findings.

| Severity and location in the reviewed commit | Reader impact and requested correction |
| --- | --- |
| Major, `docs/STUDY.md` lines 23 and 78 | A reader may interpret a school or campus mark as confirmation that a particular program qualifies. Require dated campus-specific wording, a visible program caveat, program details where supplied, and links to the IRCC requirements. |
| Major, `docs/STUDY.md` line 53 | The current DLI directory has no historical opening or closing dates. Label the catalogue date on city trends and exports. State that historical bounds assume the listed campus footprint. |
| Major, `docs/STUDY.md` lines 70–72, 98–99 | The earnings geography is the province of the public institution of graduation. The two cross-sectional values refer to different populations. Identify both facts wherever the figures appear together. |

The reviewer independently counted 615 listed DLI numbers, 1,415 campus rows, 1,099 distinct DLI numbers, 1,107 IRCC field rows and 1,096 codes. The September national workbook total is 21,995 and appears twice in different summary layouts. The Ontario tuition and earnings spot checks reproduced $50,088, $53,000 and $72,500. The reviewer confirmed that CKAN labels its CMA files as archived. The 23 validation commands and production build passed. Chromium checks of Sources and Immigration at 1440 and 390 pixels found working keyboard skip links, no horizontal overflow and a clean console.

The implementer added the required caveat and official verification links for each campus, required the catalogue vintage on historical charts and exports, and clarified institution geography and distinct populations in the paired earnings figures. The same reviewer checked the revised text at `1a2841d` against the IRCC directory and Statistics Canada guide sections 3.2–3.3. **PASS** after one correction round. All three findings are resolved.
