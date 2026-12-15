import type { ProvinceCode } from '../types/contract';

export const reviewed = '2026-12-15';
export const craGuide = 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/t4114/canada-child-benefit.html';
export const eligibility = 'https://www.canada.ca/en/revenue-agency/services/child-family-benefits/canada-child-benefit-overview/canada-child-benefit-before-you-apply.html';
export const healthCards = 'https://www.canada.ca/en/health-canada/services/health-cards.html';
const healthReport = 'https://www.canada.ca/en/health-canada/services/publications/health-system-services/canada-health-act-annual-report-2024-2025.html#a3.';
const cra = 'https://www.canada.ca/en/revenue-agency/services/child-family-benefits/provincial-territorial-programs/';
const agreement = 'https://www.canada.ca/en/early-learning-child-care-agreement/agreements-provinces-territories/';
export const centreSurvey = 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=4210005301';
export const schoolSurvey = 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=4210007101';
export const albertaFees = 'https://www.alberta.ca/childcare-fees';

interface Programs {
  benefit: string;
  benefitUrl: string;
  subsidy: string;
  subsidyUrl: string;
  health: string;
  healthUrl: string;
}

// Provincial amounts are examples or ceilings, never part of the federal estimate.
// Health Canada sections 3.1, 3.2 and 4.1. This summary is for new permanent
// residents arriving from abroad. Interprovincial moves often follow different rules.
export const familyPrograms: Record<ProvinceCode, Programs> = {
  BC: {
    benefit: 'BC Family Benefit · Up to $145.83 a month for the first child, plus a possible $41.66 for a single parent. Income and family size affect the amount.',
    benefitUrl: cra + 'province-british-columbia.html',
    subsidy: 'The Affordable Child Care Benefit depends on income, family size and care type. Renew each year.',
    subsidyUrl: 'https://www2.gov.bc.ca/gov/content/family-social-supports/caring-for-young-children/childcarebc-programs/child-care-benefit',
    health: 'MSP normally starts after the rest of the month when residence begins plus two full months. A July start of residence would mean October 1.',
    healthUrl: healthReport + '10',
  },
  AB: {
    benefit: 'Alberta Child and Family Benefit · The base component can reach $1,529 a year for the first child. It tapers above $28,116 of family income. Check the working income component separately.',
    benefitUrl: cra + 'province-alberta.html',
    subsidy: 'Families earning under $90,000 gross may qualify for care outside school hours from full-time kindergarten to Grade 6. Hours and program type matter.',
    subsidyUrl: 'https://www.alberta.ca/child-care-subsidy',
    health: 'AHCIP can start the day you become an Alberta resident. Apply within three months to protect that date.',
    healthUrl: healthReport + '9',
  },
  SK: {
    benefit: 'Saskatchewan Low-Income Tax Credit · The child portion can reach $181 a year per child for up to two children. The credit starts to fall above $39,345 of adjusted family net income.',
    benefitUrl: cra + 'province-saskatchewan.html',
    subsidy: 'Ask a regulated provider about $10-a-day care for children under six and the extension for children turning six in kindergarten.',
    subsidyUrl: 'https://www.saskatchewan.ca/residents/family-and-social-support/child-care/federal-funding-for-early-learning-and-child-care',
    health: 'Coverage can start when you establish residence in Saskatchewan. Confirm your documents with eHealth.',
    healthUrl: healthReport + '8',
  },
  MB: {
    benefit: 'Manitoba Child Benefit · Up to $35 a month per child for lower-income families. Apply separately. Check the CCB and income assistance conditions.',
    benefitUrl: 'https://www.gov.mb.ca/fs/eia/mcb.html',
    subsidy: 'The Child Care Subsidy Program can help with fees for ages 12 weeks to 12 years. Eligibility depends on income and the need for care.',
    subsidyUrl: 'https://www.gov.mb.ca/education/childcare/families/childcare_subsidies.html',
    health: 'The report lists no waiting period for eligible residents arriving directly from abroad. Register with Manitoba Health.',
    healthUrl: healthReport + '7',
  },
  ON: {
    benefit: 'Ontario Child Benefit · Up to $146.66 a month per child under 18. The amount may fall above $26,865 of adjusted family net income.',
    benefitUrl: cra + 'province-ontario.html',
    subsidy: 'Ask your local service manager or district board about child care fee subsidies. Income and the need for care both matter.',
    subsidyUrl: agreement + 'ontario-canada-wide-2021.html',
    health: 'OHIP has no waiting period for eligible residents. Apply and confirm that you meet the residency conditions.',
    healthUrl: healthReport + '6',
  },
  QC: {
    benefit: 'Family Allowance · Retraite Québec administers this payment for eligible families with dependent children under 18. Check how to apply after a move.',
    benefitUrl: cra + 'province-quebec.html',
    subsidy: 'Compare reduced-contribution spaces with the refundable tax credit for eligible non-subsidized care using the Québec calculator.',
    subsidyUrl: 'https://www.finances.gouv.qc.ca/department/tools_services/calculators/daily_childcare_cost/tool_childcare.asp',
    health: 'The waiting period can be up to three months. Check each child separately and ask RAMQ about exceptions, including social security agreements.',
    healthUrl: healthReport + '5',
  },
  NB: {
    benefit: 'New Brunswick Child Tax Benefit · Up to $20.83 a month per child. The basic payment falls above $20,000 of adjusted family net income. Check the working income and school supplements.',
    benefitUrl: cra + 'province-new-brunswick.html',
    subsidy: 'Check the Parent Portal for the Designated Centre Parent Subsidy and the separate Childcare Assistance Program.',
    subsidyUrl: 'https://www.nbed.nb.ca/parentportal/en/ELC/',
    health: 'Medicare can start on day one for immigrants establishing permanent residence directly from abroad with the required IRCC documents.',
    healthUrl: healthReport + '4',
  },
  NS: {
    benefit: 'Nova Scotia Child Benefit · Up to $127.08 a month for each child under 18. A partial benefit may apply between $26,000 and $34,000 of adjusted family net income.',
    benefitUrl: cra + 'province-nova-scotia.html',
    subsidy: 'The Child Care Subsidy Program covers eligible children aged 12 and under in approved care. The assessed income limit is under $70,000.',
    subsidyUrl: 'https://childcarenovascotia.ca/families/child-care-subsidy',
    health: 'MSI can start on arrival for permanent residents moving permanently from another country.',
    healthUrl: healthReport + '3',
  },
  PE: {
    benefit: 'Prince Edward Island Child Benefit · $34.16 per child per month below $45,000 of adjusted family net income. The lower tier pays $24.16 up to $80,000.',
    benefitUrl: cra + 'province-prince-edward-island.html',
    subsidy: 'Ask about the Child Care Subsidy Program and capped fees at licensed Early Years Centres. Confirm current rates before accepting a space.',
    subsidyUrl: agreement + 'prince-edward-island-canada-wide-2021.html',
    health: 'Register with Health PEI. The report specifies a wait for moves within Canada. Confirm your start date directly for an arrival from abroad.',
    healthUrl: healthReport + '2',
  },
  NL: {
    benefit: 'Newfoundland and Labrador Child Benefit · Up to $157.33 a month for the first child. A partial benefit may apply above $20,397 of adjusted family net income.',
    benefitUrl: cra + 'province-newfoundland-labrador.html',
    subsidy: 'The income-tested Child Care Subsidy Program helps pay for regulated care. Apply through your regional office.',
    subsidyUrl: 'https://www.gov.nl.ca/education/childcare/childcaresubsidy/',
    health: 'MCP can start on the day of arrival to establish residence. Registration is required.',
    healthUrl: healthReport + '1',
  },
  YT: {
    benefit: 'Yukon Child Benefit · Up to $80.50 a month per child. A partial benefit may apply above $35,000 of adjusted family net income.',
    benefitUrl: cra + 'yukon.html',
    subsidy: 'Eligible lower-income families can apply for a Yukon child care subsidy in addition to universal funding at participating licensed programs.',
    subsidyUrl: 'https://yukon.ca/en/universal-child-care',
    health: 'Coverage normally begins on the first day after two complete calendar months following the arrival month.',
    healthUrl: healthReport + '11',
  },
  NT: {
    benefit: 'Northwest Territories Child Benefit · For one child, up to $67.91 a month under six or $54.33 at ages 6–17. Check the family-size and income rules.',
    benefitUrl: cra + 'northwest-territories.html',
    subsidy: 'Ask a licensed program whether it participates in the Child Care Fee Reduction Fund. Confirm the current fee after funding.',
    subsidyUrl: agreement + 'northwest-territories-canada-wide-2021.html',
    health: 'First-day coverage is possible with documentation when the NWT is your first place of residence in Canada.',
    healthUrl: healthReport + '12',
  },
  NU: {
    benefit: 'Nunavut Child Benefit · Up to $58 a month per child. A partial benefit may apply above $22,065 of adjusted family net income.',
    benefitUrl: cra + 'nunavut.html',
    subsidy: 'Participating licensed centres and home daycares can offer reduced fees for preschool children up to age six before full-time school.',
    subsidyUrl: 'https://www.gov.nu.ca/en/education-and-schools/10-day-child-care',
    health: 'Permanent residents arriving from abroad qualify for first-day coverage under the reported exception.',
    healthUrl: healthReport + '13',
  },
};
