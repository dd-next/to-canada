# My Canada Plan

Open `/plan` to assemble a report from the current budget, selected destination, saved candidate profile, jobs and immigration programs. Favourites and cities in the Compare tray are marked in the destination list. The destination selector also changes the city used in Budget. No account is required.

## Save, compare and export

1. Set your household, savings, costs and income in Budget. In Careers, set up to two occupations. In Jobs and Immigration programs, select **Save to plan** to keep individual results. Save your profile in Immigration Explorer to include the corresponding checks.
2. Enter a name and an optional arrival date. **Save new plan** creates a separate copy including the current checklist. **Update plan** replaces the loaded copy. Names can repeat. Each copy has an independent identifier.
3. Saved plans appear below the report. The comparison uses the amounts and data snapshot date recorded at save time. **Load** restores the inputs into the shared tools and recalculates the report against currently available data. Save unfinished changes before loading a different plan. Costs and the available jobs, programs or services can change between visits.
4. Select **Print / Save PDF** and choose **Save as PDF** in the browser print dialog. The print layout includes the current report, checklist, deadlines and sources. It hides the saved-plan list, comparison, navigation and input controls. The resulting file contains private amounts and any personal text entered in the plan.

## Calculations and coverage

- The page uses the same `buildModel` and study rates as Budget. CAD amounts are displayed to cents. The monthly summary assumes all earners have started and uses initial rates. Cash-flow rows for months 1, 3, 6 and 12 include start months and changes to rates. Required savings cover initial costs and cumulative month-end shortfalls. Allow separately for expenses due before payday.
- A dash means an amount is unavailable. Missing required costs can prevent a projection. Blank optional costs are excluded. The report shows the applicable rent area, data period, Market Basket Measure geography, source links and available dates.
- Suggested dates use calendar days relative to arrival. Stages cover preparation and the first 7, 30 and 90 days. Personal deadlines stay fixed after an arrival-date change. Reset a date to restore the suggestion. These are reminders. Check the actual legal, school and application deadlines separately. Completed tasks, custom tasks and due dates save automatically to the draft and to the loaded plan while its destination matches.
- Job suggestions depend on the available employer feed and may cover all of Canada when there is no local match. Saved items retain their labels after a posting or intake expires. Confirm availability at the source. Immigration checks cover selected criteria. Required settlement funds are shown separately from spending.
- Up to five categories of services come from the [Services catalogue](SERVICES.md). Recommendations use current records matching a municipal name or provincial or territorial jurisdiction. School and education resources receive priority for households with children and students. The catalogue's jurisdiction labels alone cannot establish eligibility or service boundaries.

## Storage and privacy

Browser local storage holds copies and the working checklist in `nw:plans:v1`. The active selection of jobs and programs uses `nw:plan-picks:v1`. Budget and Immigration Explorer retain their own current entries. Plan navigation uses public destination and directory identifiers. It does not serialize personal amounts, dates or profile answers into links.

Confirm **Delete** to remove one snapshot. Deleting the loaded plan also resets the working checklist and its name and date. The current budget, profile and selected jobs and programs remain in their tools. Clearing site data removes local plans along with the site's other stored settings. Plans are accessible to people using the same browser profile. Storage restrictions or a full quota can cause changes to last only for the current visit.

## Checks

Run `node scripts/check-plan.mjs` from the repository root. It checks Budget consistency, delayed starts, unavailable values, leap days, checklist rules, independent snapshots, updates, deletion, malformed records, escaped directory links and service selection.

For a browser check, save two destinations with different amounts. Reload the first, export to PDF and compare the monthly summary and cash flow with Budget. Verify that no details from the other saved copy appear in the PDF. Check progress and custom deadlines after reload and verify each deletion persists.
