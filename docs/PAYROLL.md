# Budget payroll estimates

The Budget calculator estimates full-year employment income for 2026 or 2027 in all ten provinces and three territories. It defaults to 2026.

Enter one annual salary per earner. Each person gets a separate calculation before household income is added. Applying an estimate copies the average monthly total into the existing take-home field. This number stays fixed across changes to the calculator, city and Compare scenarios. Gross salaries stay in page memory and do not enter saved or shared scenarios. Changing household size or clearing the budget resets the calculator.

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

Run `npm run check:model` for annual worksheet checks in all 13 jurisdictions for both years. The expected amounts come from the published schedules applied separately to a CAD 50,000 salary. They are formula checks, without a live comparison to individual PDOC or WebRAS paycheques.

- For 2026 outside Quebec, subtract CAD 465 additional CPP from gross pay. Apply federal and provincial rates and constants to CAD 49,535. Credit base CPP of CAD 2,301.75 and EI of CAD 815 at the lowest applicable rates. Federal tax is 14% of (49,535 − 16,452 − 1,501 − 2,301.75 − 815), or CAD 3,985.14. Ontario adds a CAD 600 health premium, bringing provincial tax to CAD 2,288.18.
- For the same salary in 2026, NWT income tax is 5.9% of (49,535 − 18,198 − 2,301.75 − 815), or CAD 1,664.99. Nunavut income tax is 4% of (49,535 − 19,659 − 2,301.75 − 815), or CAD 1,070.37. Both employers also withhold CAD 1,000 in payroll tax. Annual net pay is CAD 39,768.12 in the NWT and CAD 40,362.74 in Nunavut.
- In Quebec the same salary has provincial taxable income of CAD 48,085 after the additional QPP and worker deductions. Provincial tax is 14% of (48,085 − 18,952), or CAD 4,078.62. Federal tax after the 16.5% abatement is CAD 3,302.72. After QPP of CAD 2,929.50, EI of CAD 650 and QPIP of CAD 215, take-home pay averages CAD 3,235.35 per month.
- In 2027 outside Quebec the base CPP amount becomes CAD 2,208.75 and EI becomes CAD 820. The same salary has federal tax of CAD 3,932.22. In Quebec, the worker deduction increases to CAD 1,495 and the basic amount increases to CAD 19,549, bringing provincial tax to CAD 3,988.74.
