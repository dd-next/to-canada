import { firstYear, monthlyPay, type FirstYear } from '../../model/firstYear';
import { formatCAD } from '../../lib/format';
import type { ProvinceCode } from '../../types/contract';
import { Select } from '../ui/Select';
import type { Scenario, ScenarioModel } from './scenario';

const money = (v: number | null) => formatCAD(v, 2);
const changes = (current: number) => [...new Set([-100, -50, -25, -20, -10, -5, 0, 5, 10, 20, 25, 50, 100, current])]
  .sort((a, b) => a - b).map(n => ({ value: String(n), label: n ? (n > 0 ? '+' : '') + n + '%' : 'No change' }));

function SavingsChart({ year }: { year: FirstYear }) {
  if (year.finalSavings === null) return null;
  const savings = year.months.map(m => m.savings!);
  const high = Math.max(0, ...savings);
  const low = Math.min(0, ...savings);
  const scale = (value: number) => 100 * value / (high - low || 1);
  return <div aria-hidden="true" className="cashflow__chart">
    <div className="cashflow__baseline" style={{ bottom: scale(-low) + '%' }} />
    {savings.map((value, i) => <div key={i} className="cashflow__column">
      <span title={`Month ${i + 1} · ${formatCAD(value, 2)}`} className={value < 0 ? 'cashflow__bar is-negative' : 'cashflow__bar'}
        style={{ bottom: scale(Math.min(0, value) - low) + '%', height: scale(Math.abs(value)) + '%' }} />
      <span className="cashflow__month">{i + 1}</span>
    </div>)}
  </div>;
}

type Props = {
  scenario: Scenario;
  model: ScenarioModel;
  code?: ProvinceCode;
  patch: (changes: Partial<Scenario>) => void;
};

export function YearProjection({ scenario: s, model, code, patch }: Props) {
  const { year, result, inputs } = model;
  const gap = year?.lowestSavings;
  const firstGap = year?.months.find(row => row.savings !== null && row.savings < 0);
  const missing = [...result.missingRequiredRecurring, ...result.missingOneTime];
  const delays = [1, 3, 6].map(search => {
    const startMonth = search + 1;
    const dates = s.earners.length ? { earners: s.earners.map(e => ({ ...e, startMonth })) } : { incomeStartMonth: startMonth };
    const plan = { ...s, ...dates };
    return { search, dates, year: firstYear(result, s.buying ? 0 : model.rent.value ?? 0, s.rentChange,
      monthlyPay(plan, code), monthlyPay(plan, code, true)) };
  });

  return <section className="budget__year panel" aria-labelledby="cashflow-title">
    <h2 className="h3" id="cashflow-title"><span className="step-number">4</span> · Your first 12 months</h2>
    <div className="cashflow">
      <p>Adjust {s.buying ? 'pay' : 'rent and pay'} from month 7 to test a change. These assumptions leave the baseline monthly budget unchanged.</p>
      <div className="budget__lines">
        {!s.buying && <Select label="Rent change" value={String(s.rentChange)} options={changes(s.rentChange)}
          onChange={v => patch({ rentChange: Number(v) })} />}
        <Select label={s.earners.length ? 'Gross salary change' : 'Net income change'}
          value={String(s.payChange)} options={changes(s.payChange)} onChange={v => patch({ payChange: Number(v) })} />
      </div>
      {s.earners.length > 0 && <p className="field__hint">The change applies to all annual salaries. Payroll uses your selected tax year throughout.</p>}
      {!year ? <p role="status" className="budget__notice">
        {missing.length ? 'Complete these costs to see your first year. ' + missing.join(', ') + '.'
          : inputs.takeHomeMonthly === null ? 'Enter household income in step 1. For salaries, also choose a place.'
          : 'Adjusted pay exceeds the supported payroll range. Reduce the salary change.'}
      </p> : <>
        <div className="cashflow__summary" role="status">
          <div><span className="label">Savings needed on arrival</span><strong>{formatCAD(year.requiredSavings, 2)}</strong></div>
          <div><span className="label">Lowest savings</span><strong>{money(year.lowestSavings)}</strong></div>
          <div><span className="label">End of year</span><strong>{money(year.finalSavings)}</strong></div>
        </div>
        {gap === null ? <p>Enter savings on arrival to see remaining cash at each month end.</p>
          : gap !== undefined && gap < 0 && <p className="budget__notice">Your first shortfall occurs {result.savingsAfterArrival! < 0 ? 'on arrival' : 'in month ' + firstGap?.month}.
            {' '}Add {formatCAD(-gap, 2)} to avoid going below zero during the year.</p>}
        <p className="field__hint">The minimum covers one-time costs and the largest cumulative shortfall at month end. Keep a buffer for bills due before payday. Negative values show unfunded costs.</p>
        <div>
          <h3 className="label">Savings by month</h3>
          <SavingsChart year={year} />
          <div className="cashflow__scroll" tabIndex={0} role="region" aria-label="Monthly income and expenses">
            <table className="data-table">
              <caption className="sr-only">Cash flow in Canadian dollars, after {money(result.oneTimeTotal)} of arrival costs</caption>
              <thead><tr><th scope="col">Month</th><th className="n" scope="col">Income</th><th className="n" scope="col">Costs</th>
                <th className="n" scope="col">Balance</th><th className="n" scope="col">Savings</th></tr></thead>
              <tbody>{year.months.map(row => <tr key={row.month}>
                <th scope="row">{row.month}</th><td className="n">{money(row.income)}</td><td className="n">{money(row.spending)}</td>
                <td className="n">{money(row.balance)}</td>
                <td className={row.savings !== null && row.savings < 0 ? 'n is-negative' : 'n'}>{money(row.savings)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </div>
        <h3 className="label">What if the job search takes longer?</h3>
        <p>Compare full months without pay. Selecting a search length replaces all first paid months in step 1.</p>
        <div className="cashflow__alternatives">
          {delays.map(({ search, dates, year: alternate }) => alternate && <button type="button" key={search}
            onClick={() => patch(dates)}>
            <span className="label">{search} {search === 1 ? 'month' : 'months'}</span>
            <strong>{formatCAD(alternate.requiredSavings, 2)} needed</strong>
            <span>Pay starts in month {search + 1}</span>
          </button>)}
        </div>
      </>}
    </div>
  </section>;
}
