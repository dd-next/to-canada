# Stage 2 fields and occupations review

Independent review of `c215a76..59f8fc6`.

| Severity | Location in reviewed commit | What a reader could see and requested correction |
| --- | --- | --- |
| Major | `pipeline/study/fields.py:133` | A closed one-row table with a new page date can replace the whole field list. On the reviewed date, substituting a duplicate category/code row can also preserve both cardinalities. Verify unique category/CIP memberships and reconcile each source edition against an independently reviewed complete inventory. Retain the published snapshot when the inventory cannot be verified. |
| Major | `src/components/study/OccupationStudy.tsx:29` | In the registered-nurse college panel, the health field estimate is immediately followed by 186 IRCC codes including dentistry degrees. The Census did not observe these six-digit programs for nurses or classify the IRCC list by the displayed credential. Make each group’s count and the scope of the separate code list explicit, including that the school confirms a program’s credential and six-digit code. |
| Major | `pipeline/study/check.py:119`, `pipeline/study/run.py:97` | A static file containing only the two sampled nursing occupations passes reuse and validation. Other profiles would report unavailable data. Reconcile the whole NOC directory to published individual groups and documented Census exceptions, and verify the coverage count before reuse. |
| Minor | `src/pages/StudyFieldsPage.tsx:67` | When the field file fails but the policy file loads, the page loses its link to official verification. Always offer the canonical IRCC destination on failure. |
| Minor | `src/components/study/OccupationStudy.tsx:47` | Suppressed denominator or field estimates can be described as falling below the thresholds. Distinguish unavailable estimates and a known zero/empty selection, using the source flags. |
| Minor | `src/components/study/OccupationStudy.tsx:90` | A slow but successful field-list request displays both “loading” and “unavailable.” Pass the actual request state to the occupation view so pending and failed reads are distinct. |

**First verdict: FAIL.** Three Major and three Minor findings, no Blocker or Nit. The reviewer independently reconstructed all 11,120 estimates and their count confidence bounds for 511 occupations, checked all 1,107 official rows and all 128 date-window rows, and verified every hierarchy assignment and the four series-30 subgroup memberships. All 24 workflow checks, the production build and direct source checks passed. Chromium tested both widths, keyboard and navigation, lazy loading and four feed failures.

The original implementer added a reviewed category/CIP inventory and SHA-256 membership checks, reconciled all occupation codes and the five official exclusions before Census reuse and publication, and clarified the six-digit list beside each expanded field. Study routes now distinguish suppression, a published rounded zero, threshold exclusions, and pending or failed requests. The IRCC link remains visible when the local list fails. The data contract documents the path for a verified change of membership.
