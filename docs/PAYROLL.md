# Budget payroll estimates

The Budget calculator estimates full-year employment income for 2026 or 2027 in all ten provinces and three territories. It defaults to 2026.

Choose **Monthly net pay** to keep a fixed amount across cities, including legacy budgets. **Annual salaries** applies the tax rules of each destination to each earner independently and sums the rounded monthly take-home amounts. Gross pay stays fixed when changing cities. The standard monthly balance and runway use full employment from arrival. The [first-year projection](FIRST_YEAR.md) uses actual planned start months.

The active salaries or net amount and the first paid months stay in this browser. Explicitly sharing a complete budget reveals the active numbers, including salaries and pay dates. Switching income methods clears previous pay entries. Reducing the number of adults removes excess earners. Clearing the budget starts over.

The salary target asks how much a single earner would need to cover all monthly expenses. It excludes one-time costs and assumes no other income. The calculator searches whole-dollar salaries through CAD 1 billion for an annual take-home amount covering twelve months of costs. Missing recurring amounts suppress the estimate.

## Sources checked December 12, 2026

- [CRA T4127, edition 124](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/t4127-jan/t4127-01-27e.pdf), chapters 1 and 4 and tables 8.1–8.8 and 8.22–8.29. The previous-year tables include the revised full-year 2026 figures. The [July 2026 update](https://www.canada.ca/content/dam/cra-arc/formspubs/pub/t4127-jul/t4127-jul-26e.pdf) explains why second-half withholding in British Columbia, Newfoundland and Labrador and Prince Edward Island can differ from these annual averages.
- [Revenu Québec TP-1015.F-V for 2026](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1015.F-V%282026-01%29.pdf) and [2027](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1015.F-V%282027-01%29.pdf), sections 2.1.1, 3 and 4. Quebec applies the worker deduction, QPP, QPIP, reduced EI and federal abatement.
- [CRA payroll calculator and WebRAS access](https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/payroll-deductions-online-calculator.html) for specific pay periods. Verify published changes before adding another tax year.

## Territorial payroll tax

For both years the calculator assumes the current 2% employee levy continues in the [Northwest Territories](https://gnwt.ca/business-and-economy/business-licences-taxes-and-regulations/payroll-tax) and [Nunavut](https://www.gov.nu.ca/en/taxation-and-insurance/payroll-tax). Employers withhold this amount separately from territorial income tax. For someone living and working there all year, the levy applies to the entire ordinary salary before CPP deductions, with no earnings cap. Work location determines liability. Residence alone does not.

- In the NWT, employees spending more than half their working time there for an employer pay on all their earnings from that employer. Special exemptions include retirement pensions, qualifying clergy residence deductions and certain payments to religious orders.
- Nunavut counts more than half of the days worked for an employer as normally working there. Its CAD 5,000 annual exemption applies only to employees who normally work elsewhere. Above that threshold those employees pay on all Nunavut remuneration.
- Use manual take-home pay for cross-border or rotational work, exempt income, or claims such as northern residents deductions. The estimate excludes tax return credits and refunds.

## Method and checks

Assume continuous employment in the province or territory of residence, one employer per person, ordinary insurable and pensionable earnings, basic personal claims and no added credits or deductions. This excludes part-year arrivals, cross-border workers, self-employment, special pension elections, bonuses, benefits, dependant claims, tuition credits, union dues and retirement savings. Refundable credits and return-only reductions can change the final tax bill. Pay frequency divides estimated yearly take-home pay into 12, 24, 26 or 52 equal averages. Actual withholding varies by pay date, rounding, midyear changes and when contribution caps are reached.

Run `npm run check:model` for the annual worksheets and the independent pay-period checks below. Both run offline. The annual worksheet amounts come from the published schedules applied separately to a CAD 50,000 salary.

- For 2026 outside Quebec, subtract CAD 465 additional CPP from gross pay. Apply federal and provincial rates and constants to CAD 49,535. Credit base CPP of CAD 2,301.75 and EI of CAD 815 at the lowest applicable rates. Federal tax is 14% of (49,535 − 16,452 − 1,501 − 2,301.75 − 815), or CAD 3,985.14. Ontario adds a CAD 600 health premium, bringing provincial tax to CAD 2,288.18.
- For the same salary in 2026, NWT income tax is 5.9% of (49,535 − 18,198 − 2,301.75 − 815), or CAD 1,664.99. Nunavut income tax is 4% of (49,535 − 19,659 − 2,301.75 − 815), or CAD 1,070.37. Both employers also withhold CAD 1,000 in payroll tax. Annual net pay is CAD 39,768.12 in the NWT and CAD 40,362.74 in Nunavut.
- In Quebec the same salary has provincial taxable income of CAD 48,085 after the additional QPP and worker deductions. Provincial tax is 14% of (48,085 − 18,952), or CAD 4,078.62. Federal tax after the 16.5% abatement is CAD 3,302.72. After QPP of CAD 2,929.50, EI of CAD 650 and QPIP of CAD 215, take-home pay averages CAD 3,235.35 per month.
- In 2027 outside Quebec the base CPP amount becomes CAD 2,208.75 and EI becomes CAD 820. The same salary has federal tax of CAD 3,932.22. In Quebec, the worker deduction increases to CAD 1,495 and the basic amount increases to CAD 19,549, bringing provincial tax to CAD 3,988.74.

## Pay-period comparisons on December 12, 2026

The [CRA Payroll Deductions Online Calculator (PDOC)](https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/payroll-deductions-online-calculator.html) used version 2026-12-03. To reproduce the salary checks, leave both names blank, select the province or territory, and use the default basic TD1 amounts, 12 pensionable months, no extra payments or claims and zero prior earnings and contributions. Use CAD 2,010 every two weeks for 26 periods (CAD 52,260 a year). This stays below the annual contribution caps in both years.

The [model checks](../scripts/check-model.mjs) compare each deduction and net pay against the January 15 calculation for each jurisdiction and year, with these adjustments.

- For British Columbia and Newfoundland and Labrador in 2026, average January 15 and July 15 with 13 cheques at each rate. These are separate samples with the same inputs to isolate the July changes. Prince Edward Island's new top bracket affects only taxable income above CAD 200,000.
- For the Northwest Territories and Nunavut, subtract the separate 2% payroll tax (CAD 40.20) from PDOC net pay.
- For Quebec, subtract the provincial tax and parental insurance amounts below.

The tests allow a one-cent difference per deduction or net amount. PDOC rounds individual pay-period amounts. Budget divides annual amounts by the number of payments. For the 26 biweekly comparisons, the largest difference after these adjustments was one cent. The three additional January 15 examples matched to the cent.

| Place and year | Pay frequency | Gross per payment | Net per payment |
|---|---|---:|---:|
| Ontario, 2026 | Monthly (12) | 1,800.00 | 1,637.49 |
| British Columbia, 2027 | Weekly (52) | 600.00 | 523.29 |
| Ontario, 2027 | Twice a month (24) | 2,650.00 | 2,082.16 |

### A year above the contribution ceilings

For an Alberta salary of CAD 8,000 a month in 2027, run PDOC for the 15th of each month. Start with zero balances in January. For each later month, enter the previous result's cumulative pensionable and insurable earnings, CPP, CPP2 and EI. The net amounts show why a single cheque can differ from Budget's monthly average.

| Payments | Net per payment | Contributions reaching a limit |
|---|---:|---|
| January–August | 5,893.08 | None |
| September | 5,912.76 | EI |
| October | 6,144.00 | CPP |
| November | 6,238.28 | CPP2 |
| December | 6,444.00 | All three limits already reached |

PDOC and Budget both give CAD 4,637.00 in pension contributions and CAD 1,161.12 in EI. PDOC's federal and provincial deductions total CAD 12,311.22 and CAD 6,006.98. Budget's annual estimates are CAD 12,311.20 and CAD 6,006.95. Annual net pay is CAD 71,883.68 in PDOC and CAD 71,883.73 in Budget. The test allows six cents across the twelve payments for rounding. This tolerance applies only to this example.

### Quebec provincial deductions

PDOC shows CAD 1,729.35 for Quebec on January 15, 2026, after federal tax, QPP and EI. It omits Quebec income tax and QPIP. [WebRAS](https://www.revenuquebec.ca/en/online-services/tools/webras/) could not launch during this check, so the Quebec comparisons use the following official tables. Page numbers count from the first PDF page.

| Employee deduction per pay period | 2026 | 2027 |
|---|---:|---:|
| Quebec income tax, schedule D, code A, CAD 2,000–2,019.99 | [168.92](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1015.TI-V%282026-01%29.pdf#page=37) | [165.46](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1015.TI.26-V%282027-01%29.pdf#page=5) |
| QPP, schedule D, table A, CAD 2,009.93–2,010.08 | [118.15](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1015.TR-V%282026-01%29.pdf#page=137) | [118.15](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1015.TR.26-V%282027-01%29.pdf#page=32) |
| QPIP, CAD 2,008.12–2,010.44 | [8.64](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1015.TA-V%282026-01%29.pdf#page=12) | [8.64](https://www.revenuquebec.ca/documents/en/formulaires/tp/TP-1015.TA-V%282027-01%29.pdf#page=12) |

For Quebec in 2026, the combined reference is CAD 1,729.35 − 168.92 − 8.64 = 1,551.79. PDOC already deducted QPP. The table independently checks that amount. Appendix 3 of each TP-1015.F-V guide above also supplies a worked example of reaching both QPP ceilings. The employee contributes CAD 4,895.30 in 2026 at CAD 4,000 every two weeks and CAD 5,039.60 in 2027 at CAD 4,100 every two weeks.
