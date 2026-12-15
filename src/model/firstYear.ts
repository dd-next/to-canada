import type { ProvinceCode } from '../types/contract';
import type { BudgetResult } from './budget';
import { payroll, type TaxYear } from './payroll';

export interface Earner {
  gross: number | null;
  /** First full month of pay, starting with 1 for the month of arrival. */
  startMonth: number;
}

export interface IncomePlan {
  /** An empty list selects manual household take-home pay. */
  earners: Earner[];
  taxYear: TaxYear;
  income: number | null;
  incomeStartMonth: number;
  /** Stress test adjustments from month seven, in percent. */
  payChange: number;
  rentChange: number;
}

export interface FirstYear {
  months: { month: number; income: number; spending: number; balance: number; savings: number | null }[];
  requiredSavings: number;
  lowestSavings: number | null;
  finalSavings: number | null;
}

const cents = (value: number) => Math.round(value * 100);
const adjusted = (value: number, percent: number) => Math.round(cents(value) * (100 + percent) / 100) / 100;

// Each salary is taxed separately. The start month affects cash flow only:
// annualized withholding does not estimate a part-year tax return.
export function monthlyPay(plan: IncomePlan, province?: ProvinceCode, changed = false): (Earner & { net: number })[] | null {
  const percent = changed ? plan.payChange : 0;
  if (!plan.earners.length) return plan.income === null ? null
    : [{ gross: null, startMonth: plan.incomeStartMonth, net: adjusted(plan.income, percent) }];
  if (!province) return null;
  const pay = [];
  for (const earner of plan.earners) {
    if (earner.gross === null) return null;
    const estimate = payroll(adjusted(earner.gross, percent), province, plan.taxYear);
    if (!estimate) return null;
    pay.push({ ...earner, net: estimate.monthly });
  }
  return pay;
}

export function takeHome(pay: ReturnType<typeof monthlyPay>, month = 12): number | null {
  return pay && pay.reduce((sum, e) => sum + (month >= e.startMonth ? cents(e.net) : 0), 0) / 100;
}

/** Cash needed is the deepest cumulative deficit, including the day of arrival.
 * Income and bills are netted at month end. No refunds or borrowing costs. */
export function firstYear(
  budget: BudgetResult, rent: number, rentChange: number,
  initial: ReturnType<typeof monthlyPay>, later: ReturnType<typeof monthlyPay>,
): FirstYear | null {
  if (budget.oneTimeTotal === null || budget.missingRequiredRecurring.length || !initial || !later) return null;
  const months = [];
  let flow = -cents(budget.oneTimeTotal);
  let floor = flow;
  const starting = budget.savingsAfterArrival === null ? null : cents(budget.savingsAfterArrival) - flow;
  const rentDelta = cents(adjusted(rent, rentChange)) - cents(rent);
  for (let month = 1; month <= 12; month++) {
    const income = takeHome(month < 7 ? initial : later, month)!;
    const spending = cents(budget.monthlySpending) + (month < 7 ? 0 : rentDelta);
    const net = cents(income) - spending;
    flow += net;
    floor = Math.min(floor, flow);
    months.push({ month, income, spending: spending / 100, balance: net / 100,
      savings: starting === null ? null : (starting + flow) / 100 });
  }
  return {
    months, requiredSavings: -floor / 100, lowestSavings: starting === null ? null : (starting + floor) / 100,
    finalSavings: months[11].savings,
  };
}
