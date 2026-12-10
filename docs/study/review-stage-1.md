# Stage 1 school catalogue review

Independent review of `a174cc1..aa5f10a`.

| Severity | Location in reviewed commit | What a reader could see and requested correction |
| --- | --- | --- |
| Major | `src/components/study/SchoolListing.tsx:28` | Two branches of the same school in the same city can have distinct program-detail rules. Mérici/Orizon and Collège Laflèche displayed two indistinguishable links. Retain the institution and campus from each official row in its link label. |
| Major | `pipeline/study/records.json:61` | The field requirement could be read as a test for a study permit, or as an exemption for all degrees. Identify the PGWP decision, the dates of both applications, the specific exempt credentials and flight-school rule. Reconcile the revised text with the original IRCC page. |
| Major | `pipeline/study/dli.py:189` | A page with no independent HTML inventory and a valid but truncated one-row JSON file passed the parser. It could publish false zeros and current freshness. Require positive evidence of a complete directory and add a regression test. |
| Minor | `src/pages/StudySchoolsPage.tsx:35` | Nunavut could be reached only by editing the URL. Include all provinces and territories in the selector so readers can see the genuine empty result. |

**First verdict: FAIL.** Three Major and one Minor, no Blocker or Nit. The reviewer independently reproduced records for seven schools, 1,415 source rows, 1,099 DLI numbers and 615 with listed programs. Separate source recounts gave Ottawa 22/9, Gatineau 12/12, Whitehorse 2/2, Yellowknife 1/1 and Iqaluit 0/0 (total/listed). All 24 validation commands, the 12 Study tests and the production build passed. Chromium covered seven routes at 1440 and 390 pixels, keyboard, filters, lazy loading and a simulated HTTP 503. Eight sampled official program destinations returned expected pages.

The original implementer made each program destination identify its published row and campus, including alternate institution names in search. The overview wording now gives the dates of both applications and the explicit credential and flight-school exemptions. The DLI parser requires a complete nonempty HTML inventory and reconciles its row identities with the JSON. Nunavut appears in the province selector. The updated tests exercise truncated source responses, and Chromium checks both pairs of program links and the territory filter.

**Repeat verdict: PASS on `3ce9cb0`.** All three Major findings and the Minor finding are resolved after one correction round. The reviewer reconciled all 1,557 campus entries to the original 1,415 rows and confirmed all 62 area observations. Missing and truncated inventories, a one-row JSON subset and a changed same-DLI listing were rejected. All seven revised policy quotations matched IRCC. The full validation suite and build passed, and independent Chromium runs confirmed the named program links, territory selector and seven routes at both widths.
