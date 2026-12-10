import type { StudentRates, TuitionLevel } from '../../model/student';
import type { ProvinceCode } from '../../types/contract';
import type { StudentBudgetData } from '../../types/study-costs';

/** A missing source or province keeps its cost unknown while a calculation is displayed. */
export function studentRates(data: StudentBudgetData | undefined, province: ProvinceCode | undefined, level: TuitionLevel): StudentRates {
  const point = province && level !== 'other' ? data?.byProvince[province]?.[level] : undefined;
  const feeSource = data?.sources.fees;
  const fee = (amount: number | null | undefined) => ({ value: feeSource?.status === 'ok' ? amount ?? null : null, sourceId: feeSource?.sourceId, period: feeSource?.sourceUpdated ?? undefined });
  return {
    tuition: { value: point?.value ?? null, sourceId: data?.sourceId, period: data?.period },
    permit: fee(data?.permitFee), individual: fee(data?.biometricsIndividual), family: fee(data?.biometricsFamily),
    familyMinimums: data?.sources.funds.status === 'ok' ? data.familyMinimums : [],
    additionalPerson: data?.sources.funds.status === 'ok' ? data.additionalPerson : null,
  };
}
