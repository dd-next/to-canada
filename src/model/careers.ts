import type { CoreData } from '../data/core';
import type { Place, ProvinceCode, WageTable } from '../types/contract';
import type { OutlookTable } from '../types/outlooks';
import type { StudentBudgetData } from '../types/study-costs';
import type { DirectoryPosting } from '../types/jobs';
import { buildModel, MAX_HOUSEHOLD, type Scenario } from '../components/budget/scenario';
import { studentRates } from '../components/budget/studentRates';
import { isListed, jobSearch } from '../components/jobs/search';
import { lookupWage } from '../lib/layers';
import { lookupOutlook, outlookLabel } from '../lib/outlook';
import { PROVINCE_ORDER } from '../lib/places';
import { grossAnnual } from './pay';
import { payroll, type TaxYear } from './payroll';

/** A draft may start with a saved budget from before individual salaries were available. */
export type CareerScenario = Scenario & {
  secondNoc?: string | null;
  earners?: { gross: number | null; startMonth: number }[];
  childCount?: number | null;
  taxYear?: TaxYear;
  incomeStartMonth?: number;
};

const cents = (amount: number) => Math.round(amount * 100);
function annualPay(median: number | null, annual: boolean) {
  const amount = grossAnnual(median, annual);
  return amount === null ? null : cents(amount) / 100;
}

function netPay(annual: number | null, province: ProvinceCode, year: TaxYear) {
  return annual === null ? null : payroll(annual, province, year)?.monthly ?? null;
}

// Job Bank reports these jurisdictions as one economic region each.
const singleRegion: Partial<Record<ProvinceCode, string>> = { PE: '1110', YT: '6010', NT: '6110', NU: '6210' };

export function provincialCareers(noc: string, wages: WageTable, outlooks: OutlookTable, year: TaxYear) {
  return PROVINCE_ORDER.map(province => {
    const key = singleRegion[province] ?? province;
    const cell = wages.byNoc[noc]?.[key];
    const annual = cell ? annualPay(cell[1], cell[3] === 1) : null;
    return {
      province, annual, monthly: netPay(annual, province, year), metadata: wages.metadata?.[noc]?.[key],
      outlook: outlookLabel(outlooks.byNoc[noc]?.[key]),
    };
  });
}

/** Normalize one draft without changing the stored scenario. Never drop children to fit a second earner. */
export function careerHousehold(s: CareerScenario) {
  return Math.max(s.household, (s.childCount ?? 0) + (s.secondNoc ? 2 : 1));
}

export function offerBudget(core: CoreData, base: CareerScenario, place: Place, salaries: (number | null)[], study?: StudentBudgetData) {
  const taxYear = base.taxYear ?? 2026;
  const earners = salaries.map((gross, i) => ({
    gross, startMonth: base.earners?.[i]?.startMonth ?? (i === 0 ? base.incomeStartMonth : 1) ?? 1,
  }));
  const household = Math.max(base.household, (base.childCount ?? 0) + earners.length);
  const scenario = { ...base, placeId: place.id, taxYear, household, earners, income: null };
  const pay = salaries.map(salary => netPay(salary, place.province, taxYear));
  const fits = household <= MAX_HOUSEHOLD;
  const income = pay.every(value => value !== null) ? pay.reduce((sum, value) => sum + cents(value), 0) / 100 : null;
  const model = buildModel(core, place, scenario, { studyRates: studentRates(study, place.province, base.study.level) });
  const expenses = fits && !model.result.missingRequiredRecurring.length ? model.result.monthlySpending : null;
  const balance = income !== null && expenses !== null ? (cents(income) - cents(expenses)) / 100 : null;
  return { place, scenario, pay, income, expenses, balance, fits, model };
}

/** Order only by the weaker regional outlook, then the stronger. Wage vintages and methods can differ. */
export function careerCities(core: CoreData, scenario: CareerScenario, wages: WageTable, outlooks: OutlookTable, study?: StudentBudgetData) {
  const nocs = scenario.noc ? [scenario.noc, ...(scenario.secondNoc ? [scenario.secondNoc] : [])] : [];
  if (!nocs.length) return [];
  return core.places.map(place => {
    const roles = nocs.map(noc => {
      const wage = lookupWage(wages, noc, place);
      const annual = wage ? annualPay(wage.median, wage.annual) : null;
      const outlook = lookupOutlook(outlooks, noc, place);
      return { noc, annual, monthly: netPay(annual, place.province, scenario.taxYear ?? 2026), outlook, wage };
    });
    const budget = offerBudget(core, scenario, place, roles.map(r => r.annual), study);
    const regional = roles.flatMap(r => r.outlook && !r.outlook.fallback ? [r.outlook.rating] : []);
    const reason = !budget.fits ? 'Household exceeds the budget limit'
      : regional.length < roles.length ? 'Missing regional outlook'
      : budget.income === null ? 'Missing pay benchmark'
      : budget.expenses === null || budget.model.result.missingOneTime.length ? 'Incomplete costs'
      : (budget.model.result.savingsAfterArrival ?? 0) < 0 ? 'Cash shortfall on arrival'
      : null;
    return { ...budget, roles, reason, weaker: regional.length ? Math.min(...regional) : null, stronger: regional.length ? Math.max(...regional) : null };
  }).sort((a, b) => {
    if (a.reason || b.reason) {
      if (!a.reason) return -1;
      if (!b.reason) return 1;
    } else if (a.weaker !== b.weaker || a.stronger !== b.stronger) {
      return (b.weaker ?? -1) - (a.weaker ?? -1) || (b.stronger ?? -1) - (a.stronger ?? -1);
    }
    return a.place.name.localeCompare(b.place.name, 'en-CA');
  });
}

export type CareerCity = ReturnType<typeof careerCities>[number];

export function employerRanking(postings: DirectoryPosting[], now: number, filters: {
  area?: string;
  international?: boolean;
  field?: string;
  query?: string;
}) {
  const matches = jobSearch(filters.query ?? '', true);
  const groups = new Map<string, DirectoryPosting[]>();
  for (const job of postings) {
    if (!isListed(job, now, filters.area) || !matches(job)) continue;
    if (filters.international && !job.international) continue;
    if (filters.field && !job.fields?.includes(filters.field)) continue;
    if (!groups.has(job.employer)) groups.set(job.employer, []);
    groups.get(job.employer)!.push(job);
  }
  return [...groups].map(([name, jobs]) => ({
    name, jobs,
    lmia: '/immigration/lmia?' + new URLSearchParams({ q: name }).toString(),
  })).sort((a, b) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name, 'en-CA'));
}
