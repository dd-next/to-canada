import type { BudgetLine } from './budget';

export type TuitionLevel = 'undergraduate' | 'graduate' | 'other';
export type BiometricsChoice = 'unknown' | 'none' | 'individual' | 'family';

export interface StudentInputs {
  level: TuitionLevel;
  /** The quoted fee belongs to the selected place and program level. */
  tuition: { province: string; placeId: string; level: TuitionLevel; value: number } | null;
  biometrics: BiometricsChoice;
  reserve: boolean;
  books: number | null;
  /** Includes the applicant. When empty, use the household size. */
  familySize: number | null;
}

export const DEFAULT_STUDENT: StudentInputs = {
  level: 'undergraduate', tuition: null, biometrics: 'unknown', reserve: true, books: null, familySize: null,
};

export interface OfficialCost {
  value: number | null;
  sourceId?: string;
  period?: string;
}

export interface StudentRates {
  tuition: OfficialCost;
  permit: OfficialCost;
  individual: OfficialCost;
  family: OfficialCost;
  familyMinimums: number[];
  additionalPerson: number | null;
}

export function livingMinimum(province: string | null, people: number, minimums: number[], additional: number | null): number | null {
  if (!province || province === 'QC' || !Number.isSafeInteger(people) || people < 1 || !minimums.length) return null;
  if (people <= minimums.length) return minimums[people - 1] ?? null;
  return additional === null ? null : minimums[minimums.length - 1] + (people - minimums.length) * additional;
}

export function studentCosts(settings: StudentInputs, province: string | null, household: number, rates: StudentRates, placeId: string | null = null) {
  const people = settings.familySize ?? household;
  const over = settings.tuition;
  const overridden = !!over && over.province === province && over.placeId === placeId && over.level === settings.level;
  const tuition: BudgetLine = {
    id: 'study_tuition', label: 'First-year tuition', sourceId: rates.tuition.sourceId, period: rates.tuition.period,
    amount: overridden ? over.value : rates.tuition.value, origin: overridden ? 'user' : 'sourced', required: true,
  };
  const permit: BudgetLine = {
    id: 'study_permit', label: 'Study permit fee', sourceId: rates.permit.sourceId, period: rates.permit.period,
    amount: rates.permit.value, origin: 'sourced', required: true,
  };
  const rate = settings.biometrics === 'family' ? rates.family : rates.individual;
  const bioAmount = settings.biometrics === 'none' ? 0 :
    settings.biometrics === 'unknown' || (settings.biometrics === 'family' && people < 2) ? null : rate.value;
  const biometrics: BudgetLine = {
    id: 'study_biometrics', label: 'Biometrics fee', sourceId: rate.sourceId, period: rate.period,
    amount: bioAmount, origin: settings.biometrics === 'none' ? 'user' : 'sourced', required: true,
  };
  const recurring: BudgetLine[] = [];
  if (settings.reserve) recurring.push({
    id: 'study_reserve', label: 'Monthly tuition reserve', amount: tuition.amount === null ? null : tuition.amount / 12,
    origin: 'estimate', required: true,
  });
  if (settings.books !== null) recurring.push({ id: 'study_books', label: 'Textbooks and supplies', amount: settings.books, origin: 'user' });
  return { tuition, permit, biometrics, people, oneTime: [tuition, permit, biometrics], recurring,
    minimum: livingMinimum(province, people, rates.familyMinimums, rates.additionalPerson) };
}

export function fundsDifference(savingsAfterArrival: number | null, minimum: number | null): number | null {
  return savingsAfterArrival === null || minimum === null ? null : savingsAfterArrival - minimum;
}
