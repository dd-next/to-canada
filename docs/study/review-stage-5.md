# Integrated Study release review

**First independent verdict — FAIL on `acc6d88`.** Feature base `a174cc1`, integration base `b636c2d`. The reviewer found two Major and three Minor issues. There were no Blocker or Nit issues.

| Severity | Candidate location | Reproduction and requested correction |
| --- | --- | --- |
| Major | `pipeline/study/dli.py:222` | A staged refresh received an HTTP 503 for the official DLI JSON. The 102 checked statistical and independent-feed files stayed identical. When the source recovered, its current publisher check could no longer identify what had failed. The incident contained only the Study step and exit code. Record the specific source ID and a safe reason for the failed read or content validation, including the other official Study source boundaries. |
| Major | `src/pages/PlacePage.tsx:221` | A cold visit to Gatineau downloaded 2,490,563 uncompressed bytes of schools and permits while the section was 9,472 pixels below the desktop viewport and 16,274 pixels below the mobile viewport. Defer its heavy details until the section approaches view or its fragment is requested. Preserve keyboard, loading and direct fragment behaviour. |
| Minor | `src/components/budget/BudgetResults.tsx:158` | A Halifax college-diploma applicant with unknown tuition and the monthly reserve enabled sees a dash in the headline, but “Total”, $3,406 and 100% in the breakdown. The accessible chart also calls that full monthly spending. Label the known subtotal, percentages and missing input consistently. |
| Minor | `pipeline/study/applicant_costs.py:212` | The Quebec source record retains federal IRCC provenance but shows the verified MIFI destination as text. Provide a labelled, keyboard-accessible provincial referral with the partial status and observed retrieval limits intact. |
| Minor | `src/pages/SourcesPage.tsx:14` | Opening the copied Quebec registry fragment in a new tab left the record 12,599 pixels below the desktop viewport and 20,509 below the mobile viewport. Scroll to the record after the registry mounts, and preserve in-page navigation. |

The reviewer independently read 1,415 original DLI rows, the IRCC field inventory and both credential groups for NOCs 31301 and 33102. Ottawa reconciled to 22 schools and nine listed; Gatineau to 12 and 12. The September 2026 national permit count was 21,995. The latest twelve months summed to 239,750 and the published 2023 calendar total was 525,770. The school workbooks yielded 0–85 at Whitehorse, 0–25 at Yellowknife and 205–585 at Brandon. Conestoga’s shared institutional flow was 5,960. Ontario’s tuition means of $50,088 and $23,079, both original graduate medians and group sizes, the federal $68,372 eight-person minimum, applicant fees and 24-hour regular-term limit reconciled.

All 24 workflow checks, production build, direct Study and 85 application-wide original-source checks passed. The reviewer inspected 28 captures, rendered all 14 required routes at both widths, exercised private sharing in fresh browser contexts and checked the three current IRCC workbooks, five WDS releases, nine Study details, 34 sources and the unchanged LMIA README block. The lead also ran the conditional LMIA validation in a separate copy, reproducing 448,552 rows across 40 periods.

## Corrections submitted for independent verification

- Study readers now record the canonical source and a safe error description when a publisher download or validation fails. An isolated production-style staged refresh with an HTTP 503 from the DLI payload retained all 215 checked public and processed JSON files byte for byte. After the official read succeeded again, the incident still identified `ircc-dli`, its canonical page and the earlier HTTP 503.
- A cold Chromium visit to Gatineau downloaded zero bytes of school and permit detail at both viewport sizes. Scrolling to the section or using its keyboard link then loaded both files. Direct navigation to Toronto’s `#study` also reached the section on desktop and mobile.
- With Halifax college tuition unspecified and the reserve enabled, the breakdown labelled $3,406 as the known monthly subtotal, explained the missing reserve and labelled percentages as shares of known spending. The accessible chart used the same subtotal.
- The partial Quebec source kept federal retrieval provenance and gained a labelled MIFI link. Direct and in-page Sources fragments reached the requested record and its keyboard-accessible referral at both viewport sizes.
- All nine Study payloads matched the first candidate’s statistical values and coverage. The refreshed source registry added the provincial referral. The complete Census rebuild, 85 application-wide source checks, full workflow and 14-route Chromium run passed on the corrected output.

## Second independent verdict — FAIL on `1c7a19d`

The same reviewer closed both Major and all three Minor findings from the first review. One new Minor remained. There were zero open Blocker, Major or Nit findings.

| Severity | Candidate location | Reproduction and requested correction |
| --- | --- | --- |
| Minor | `src/components/sources/FreshnessTable.tsx:53` | When Statistics Canada’s TLAC survey discovery page returned HTTP 503, the receipt identified that page. The incident link opened the last published respondent guide instead, at both viewport sizes. Open the verified official URL from the incident, keep its publisher label and preserve the published guide entry in the registry. |

The reviewer confirmed that the DLI outage retained 215 JSON files and kept its incident after recovery, nested failures identified the right publisher and three local errors had no publisher attribution. Cold Gatineau visits requested zero detail bytes. Scrolling, a keyboard fallback without an observer and the Toronto fragment loaded each file once. For Halifax, specifying $14,400 in annual tuition changed a $3,406 known subtotal to a $4,606 complete total. Both Quebec links were reachable and its provincial dates remained unknown. The direct source checks, 61 Study tests, all 24 workflow commands, build, private sharing and all 14 routes at both widths passed. The reviewer independently reproduced original values for schools, permits, tuition and both graduate cohorts.

### Second correction

The TLAC reader and Sources now share the official SDDS 3123 survey address and the versioned guide URL used by that survey. An incident can open the verified discovery page or the exact relevant guide edition. The registry keeps its published edition. An unrecognized address falls back to the registered source. The original implementer exercised the actual 503 receipt with keyboard activation at both widths and reproduced the existing V16 source record from the guide’s 22 Appendix A categories. The published data did not require regeneration.

## Final independent verdict — PASS

The third pass verified `14503562d3ffff675df2639650199007b6866116` against feature base `a174cc1c2bbb0439ca72de96f760db5eb6458e45` and integration base `b636c2dfa5c87a762cff7ef2b1727fb0b30b06c1`. Two Major and four Minor findings were resolved across three passes. The open inventory is zero at every severity.

The reviewer caused the actual guide reader to receive an HTTP 503 during a staged refresh. The 215 checked JSON files retained their bytes. Keyboard activation opened the exact official survey URL at 1440 and 390 pixels. Seven incident-link cases passed at each width, including an unknown source or unverified address. The registry preserved the V16 guide, its February 18 release, December 10 retrieval and 2026/27 reference period. The original 69,616-byte guide reproduced all 22 Appendix A groups.

All 24 workflow checks, 61 Study tests, 85 application-wide original-source checks and the production build passed. Direct comparisons reconciled 5,620 tuition values, 944 graduate measures and 1,677 provincial permit cells. The optional LMIA run reproduced 448,552 rows and 40 periods. All 14 routes rendered at both widths with clean consoles and no horizontal overflow. The nine public Study details, 28 screenshots and generated LMIA README block matched the second candidate byte for byte. The previous five fixes, private share round trips and ordinary navigation all passed again.
