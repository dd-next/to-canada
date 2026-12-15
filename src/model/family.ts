import fees from '../data/family-care.json';
import type { ProvinceCode } from '../types/contract';
import type { CoreData } from '../data/core';
import { finderSafety } from '../data/safety';
import { regionalCare } from '../data/regionalCare';
import { municipalValue } from './shortlist';
import { MAX_AMOUNT, MAX_HOUSEHOLD, type Scenario } from '../components/budget/scenario';

export interface CcbProfile {
  ages: number[];
  afni: number | null;
  taxResident: boolean;
  caregiver: boolean;
  status: 'unknown' | 'eligible' | 'temporary' | 'waiting';
  custody: 'full' | 'shared' | 'mixed';
}

const cents = (amount: number) => Math.round((amount + 1e-8) * 100) / 100;
const childAge = (age: number) => Number.isInteger(age) && age >= 0 && age < 18;

// CRA T4114(E) Rev. 26. Fixed upper-bracket deductions include rounding in
// the published worksheet. Do not carry through the unrounded lower bracket.
export function childBenefit({ ages, afni, taxResident, caregiver, status, custody }: CcbProfile) {
  if (status === 'waiting') return { reason: 'The temporary residence conditions are still pending. Check again when they are met.' };
  if (custody === 'mixed') return { reason: 'Use the CRA calculator for children with different custody arrangements.' };
  if (!taxResident || !caregiver || status === 'unknown')
    return { reason: 'Confirm each eligibility condition to see a planning estimate.' };
  if (!ages.length || !ages.every(childAge)) return { reason: 'Include only eligible children under 18.' };
  if (afni === null || !Number.isFinite(afni) || afni < 0) return { reason: 'Enter your 2025 adjusted family net income.' };
  const bracket = Math.min(ages.length, 4) - 1;
  const maximum = ages.reduce((sum, age) => sum + (age < 6 ? 8157 : 6883), 0);
  const deduction = afni > 82847
    ? [3123, 6022, 8476, 10260][bracket] + (afni - 82847) * [0.032, 0.057, 0.08, 0.095][bracket]
    : Math.max(afni - 38237, 0) * [0.07, 0.135, 0.19, 0.23][bracket];
  const reduction = Math.min(maximum, cents(deduction));
  const annual = cents((maximum - reduction) * (custody === 'shared' ? 0.5 : 1));
  return { maximum, reduction, annual, monthly: cents(annual / 12), lumpSum: annual > 0 && annual < 240 };
}

export function feeReference(province: ProvinceCode, age: number, days: number) {
  if (!childAge(age) || age > 12) return null;
  const rates = fees.rates[province];
  if (age < 6) {
    const row = age < 4 ? rates.younger : rates.older;
    return {
      band: age < 4 ? 'Ages 0–3' : 'Ages 4–5',
      amount: row.amount, caution: row.quality === 'E',
      range: 'lower' in row ? [row.lower, row.upper] : null,
    };
  }
  if (!Number.isInteger(days) || days < 1 || days > 31) return null;
  const school = rates.school;
  return {
    band: school.group, daily: school.amount, amount: cents(school.amount * days),
    range: null, caution: school.quality === 'E',
  };
}

export function totalCare(province: ProvinceCode, ages: number[], days: number) {
  if (!ages.length) return null;
  let amount = 0;
  for (const age of ages) {
    const reference = feeReference(province, age, days);
    if (reference?.amount == null) return null;
    amount += reference.amount;
  }
  return cents(amount);
}

export function minimumAdults(s: Scenario) {
  const earners = 'earners' in s && Array.isArray(s.earners) ? s.earners.length : 0;
  return Math.max(earners, 'secondNoc' in s && s.secondNoc ? 2 : 1);
}

export function initialHousehold(s: Scenario) {
  const known = 'childCount' in s && typeof s.childCount === 'number' && s.childCount > 0 ? s.childCount : null;
  const adults = known ? s.household - known : Math.max(minimumAdults(s), Math.min(2, s.household));
  const count = known ?? Math.max(1, s.household - adults);
  return { adults, count };
}

export function familyScenario(s: Scenario, placeId: string, adults: number, childCount: number,
  childcare: number | null, activities: number | null) {
  const household = adults + childCount;
  if (!Number.isInteger(adults) || adults < minimumAdults(s) || !Number.isInteger(childCount)
      || childCount < 1 || household > MAX_HOUSEHOLD || childcare === null
      || !Number.isFinite(childcare) || childcare < 0 || childcare > MAX_AMOUNT
      || (activities !== null && (!Number.isFinite(activities) || activities < 0 || activities > MAX_AMOUNT))) return null;
  const user: Scenario['user'] = { ...s.user, childcare };
  if (activities === null) delete user.children;
  else user.children = activities;
  return { ...s, household, childCount, placeId, user };
}

export const priorities = {
  burden: 'Fewer renters spending 30% or more on shelter',
  transit: 'More commuters using transit',
  care: 'More adults with a primary care provider',
};
export type Priority = keyof typeof priorities;

export function rankFamilies(core: CoreData, by: Priority, belowNational: boolean, minimumCare: number) {
  const rows = core.places.flatMap(place => {
    const provider = regionalCare(place);
    const safety = finderSafety(place);
    if (minimumCare && (provider?.provider == null || provider.provider < minimumCare)) return [];
    if (belowNational && (!safety || safety.overall > safety.canada)) return [];
    const burden = municipalValue(core, place, 'renter_cost_burden')?.value;
    const transit = municipalValue(core, place, 'municipal_transit_share')?.value;
    const value = { burden, transit, care: provider?.provider }[by];
    if (value == null) return [];
    return [{ place, value, provider, safety, burden, transit }];
  });
  const sign = by === 'burden' ? 1 : -1;
  return rows.sort((a, b) => sign * (a.value - b.value) || a.place.name.localeCompare(b.place.name, 'en'));
}
