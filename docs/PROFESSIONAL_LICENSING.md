# Professional licensing

The December 12, 2026 review links an occupation, a defined task or designation and the province or territory where the person plans to work. The same licence information can appear in multiple city profiles. It does not measure hiring demand, immigration eligibility or how easy it is to qualify.

## Coverage

| Measure | Before | Reviewed snapshot |
|---|---:|---:|
| Distinct NOC 2021 unit groups | 32 | 50 |
| NOCs with a row in every province and territory | 15 | 36 |
| Occupation, jurisdiction and variant records | 217 | 486 |
| Licensing source records | 48 | 152 |
| Records with published fees for at least one step | 21 | 159 |
| Records with a time estimate or deadline for at least one step | 21 | 117 |

The snapshot has 411 regulated records, 45 where the rules vary and 30 where the requirement remains unconfirmed. No missing record or unconfirmed requirement is treated as unregulated. Only 51 records contain pre-arrival guidance, including conditions or regulator recommendations. These are not 51 approvals to apply abroad. Fee and time coverage includes shared national steps and previously reviewed BC and Alberta trade routes. There are 54 reusable guidance entries. A single guidance entry can apply to multiple records.

The review covered all 13 jurisdictions for registered nurses (31301), licensed practical nurses (32101), nurse practitioners (31302), physicians (31100–31102), dentists (31110), pharmacists (31120), teachers (41220–41221), early childhood educators (42202), psychologists (31200), social workers (41300), physiotherapists (31202), occupational therapists (31203), medical laboratory technologists (32120), construction and industrial electricians (72200–72201), plumbers (72300), professional engineers (12 unit groups), architects (21200), accountants (11100) and pharmacy technicians (32124).

Registered psychiatric nurses share a NOC with registered nurses. The new 31301 route covers RNs only. The CPA route concerns designated accountants. The software engineering notes distinguish the title from the practice of professional engineering. Existing named trade variants still apply only to the reviewed work. The Jobs selector operates independently of the vacancy search. A match to a broad NOC does not automatically add a badge to a posting.

## Evidence and scope

- The [Statistics Canada NOC elements CSV](https://www.statcan.gc.ca/en/subjects/standard/noc/2021/indexV1/noc-2021-v1.0-elements.csv) supplies national employment requirements by five-digit code. The reviewed file had SHA-256 `50c3e31a90b0150cc5b8efd29ec020c2fd9ea5fc5b0a171ed65d3cd9a0abf32f`. NOC 2021 is a classification vintage. For example, the existing BC construction electrician evidence takes precedence over older trade wording. Entry conditions, exemptions and current practice permissions require local verification.
- Official directories identify regulators. Authorities with a shared website or an uncertain direct destination link to a verified directory. [CCRNR](https://www.ccrnr.ca/our-members), [CCPNR](https://ccpnr.ca/about/membership/), [MCC](https://mcc.ca/about/partner-organizations/medical-regulatory-authorities/) and [CDRAF](https://www.cdraf.org/dental-regulators) cover nursing, medicine and dentistry. A national exam or credential assessment cannot itself grant provincial authorization.
- [Pharmacists’ Gateway Canada](https://www.pharmacistsgatewaycanada.ca/how-to-apply/) provides provincial requirements and a separate territorial route. For Yukon the local regulator specifies practice within the preceding two years, while Gateway describes two years of experience. The entry flags this difference. Manitoba pharmacy technicians use a [professional listing](https://www.napra.ca/resources/national-statistics/).
- [Pathways to Teach Canada](https://pathwaystoteach.ca/get-certified-to-teach), [ACPRO](https://acpro-aocrp.ca/internationally-educated-applicants/jurisdictional-application-requirements/), [CASW](https://www.casw-acts.ca/en/regulation-association-education/regulatory-bodies), [CAPR](https://alliancept.org/), [ACOTRO](https://acotro-acore.org/links/) and [CAMLPR](https://camlpr.org/become-an-mlt/registration-and-employment/) cover distinct professions and assessment routes. Quebec has its own OT assessment. The [Nunavut Psychologists Act](https://www.nunavutlegislation.ca/en/consolidated-law/psychologists-act-official-consolidation) supplies direct evidence even though ACPRO lists no territorial member. For Nunavut dentistry the listed 2020, 2024 and 2025 amendments were checked against sections 2 and 89 of the consolidation.
- [Red Seal](https://red-seal.ca/eng/contact/contact.shtml), [Engineers Canada](https://engineerscanada.ca/become-an-engineer/overview-of-licensing-process), [ROAC](https://roac.ca/about-cala/member-organizations/) and provincial CPA organizations provide trade and professional routes. A Red Seal designation alone does not establish compulsory certification. The directory shows a qualification for a specific job or title only when the evidence supports it.

The [curated evidence](../pipeline/regulation/professions.json) and [earlier reviewed records](../pipeline/regulation/records.json) contain the complete URL list. New source records inherit the review date of the evidence batch unless individually dated. The original source dates remain in older entries. Each pathway cites its own pages. The fee for document evaluation, a course, an examination, an application, initial registration or renewal is only the named component. Timing can cover assessment, practice or an expiry deadline. These values are not totals and should never be summed or used in a ranking.

## Implementation and review

`pipeline/regulation/run.py` joins hand-reviewed inputs by source, pathway and NOC. It rejects unknown references, duplicate source keys and competing trade definitions. Publication adds the generated timestamp. Profession profiles, Jobs, both city profile templates, Study and the field search use the same directory. Open `/jobs/occupation/31301?place=toronto#licensing` or `/jobs/occupation/31301?jurisdiction=ON#licensing`. An explicit city takes precedence. The selector defers the request until opened unless an occupation is already selected.

For a refresh, read the linked pages, check the exact role and scope, update only the dates of the records actually read, and run the following from the repository root.

```sh
python3 -I pipeline/regulation/run.py
npm run data:freshness
npm run data:build
python3 -I pipeline/tests/test_regulation.py
npm run check:regulation
npm run data:check
npm run typecheck
npm run build
```

The optional `--verify` probe checks reachability only. It cannot approve changes to rules or reset the manual review date. A failed fetch must leave the last verified facts intact. The UI flags reviews older than 180 days. Follow the source registry for publisher checks and changes.

The principal gaps are local rules for some territorial allied health professions, territorial and provincial assessment exceptions, and the cost and duration of individual registration routes. Absence from a regulator list cannot determine whether work is permitted. Future reviews should prioritize local statutes, regulator-specific entry classes and fee schedules before adding further national summaries.
