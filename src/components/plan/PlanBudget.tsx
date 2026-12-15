import { Link } from 'react-router-dom';
import { formatCAD, formatDate, formatPeriod } from '../../lib/format';
import { summarize } from '../../model/plan';
import { depositRules } from '../../model/deposits';
import { useCore } from '../../data/core';
import { mbmCaveat, mbmRegionName, rentArea, rentLabel, type Scenario, type ScenarioModel } from '../budget/scenario';
import type { Place } from '../../types/contract';

const money = (n?: number | null) => formatCAD(n, 2);

export function PlanBudget({ place, scenario: s, model }: { place: Place; scenario: Scenario; model: ScenarioModel }) {
  const { manifest, sourceById } = useCore();
  const { result, year, rent, inputs } = model;
  const totals = summarize(model);
  const missing = [...result.missingRequiredRecurring, ...result.missingOneTime];
  const sourceIds = new Set([...inputs.recurring, ...inputs.oneTime]
    .filter(l => l.origin !== 'user').map(l => l.sourceId).filter((id): id is string => !!id));
  const region = mbmRegionName(model.mbm);
  const deposit = s.autoDeposit && !s.buying && depositRules[place.province];
  return <section className="plan-section plan-budget">
    <div className="plan-heading"><h2 className="h2">Year one in {place.name}</h2>
      <Link className="link plan-screen" to="/budget">Edit budget →</Link></div>
    <dl className="plan-numbers num">
      <div><dt>Monthly take-home</dt><dd>{money(totals.income)}</dd></div>
      <div><dt>Monthly spending</dt><dd>{money(totals.spending)}</dd></div>
      <div><dt>Monthly balance</dt><dd>{money(totals.balance)}</dd></div>
      <div><dt>Savings after 12 months</dt><dd>{money(totals.final)}</dd></div>
    </dl>
    <p className="plan-note">CAD at full employment and initial rates for the monthly figures. The projection includes your start months and rate changes. A dash means information is missing.</p>
    {!!missing.length && <p className="plan-alert">Complete these costs in Budget · {missing.join(', ')}.</p>}
    {totals.income === null && <p>Enter your pay in Budget to see cash flow. Enter zero for a year without earnings.</p>}
    {s.savings === null && <p>Enter savings in Budget to see your cash balance.</p>}
    {totals.income !== null && !missing.length && !year && <p className="plan-alert">Review the salary change in Budget to calculate the projection.</p>}
    {totals.lowest !== null && totals.lowest < 0 && <p className="plan-alert">You would need {money(-totals.lowest)} more to cover the largest shortfall.</p>}
    <div className="plan-columns">
      <div className="plan-body">
        <h3 className="h3">Arrival costs</h3>
        <dl className="plan-lines num">
          <div><dt>Savings on arrival</dt><dd>{money(s.savings)}</dd></div>
          {inputs.oneTime.map(line => <div key={line.id}><dt>{line.label}</dt><dd>{money(line.amount)}</dd></div>)}
          <div><dt>One-time costs</dt><dd>{money(totals.upfront)}</dd></div>
          <div><dt>After arrival costs</dt><dd>{money(result.savingsAfterArrival)}</dd></div>
          <div><dt>Savings needed on arrival</dt><dd>{money(totals.needed)}</dd></div>
          <div><dt>Lowest savings</dt><dd>{money(totals.lowest)}</dd></div>
        </dl>
        <p className="plan-note">The minimum covers arrival costs and cumulative month-end shortfalls. Keep a buffer for bills due before payday. Blank optional costs are excluded.</p>
        {deposit && <p className="plan-note"><a href={deposit.url} className="link">Deposit rule in {place.province}</a> · {deposit.note}</p>}
      </div>
      <div className="plan-body">
        <h3 className="h3">Monthly costs</h3>
        <dl className="plan-lines num">
          {inputs.recurring.map(line => <div key={line.id}><dt>{line.label} <small>{line.origin === 'user' ? 'your amount' : line.origin}</small></dt><dd>{money(line.amount)}</dd></div>)}
        </dl>
        {!s.buying && <p className="plan-note">{s.unit} · {rent.overridden ? 'Your rent for this city' : rentLabel[s.rentBasis]}
          {!rent.overridden && rent.sourced && <> · {rentArea(rent.sourced)} · {formatPeriod(rent.sourced.period)}
            {rent.sourced.flags?.includes('use_with_caution') && ' · Use with caution'}</>}
          {!rent.overridden && !rent.sourced && <> · {rent.missingWhy}</>}</p>}
        {region && <p className="plan-note">Market Basket Measure · {region}. {mbmCaveat(model.mbm, place)}</p>}
      </div>
    </div>
    <h3 className="h3">Pay and cash flow</h3>
    {s.earners.length ? <>
      <p>{s.taxYear} payroll estimates for {place.province}. Annualized deductions can differ from your actual tax return.
        {s.taxYear === 2027 && ' Proposed changes in the 2027 tables may still need legislative approval.'}</p>
      {s.earners.map((e, i) => <p key={i}>Person {i + 1} · {money(e.gross)} annual gross · first paid month {e.startMonth}</p>)}
    </> : <p>Fixed household net income · {money(s.income)} per month from month {s.incomeStartMonth}</p>}
    {(s.payChange !== 0 || (!s.buying && s.rentChange !== 0)) && <p>From month 7 · {s.earners.length ? 'gross pay' : 'net pay'} {s.payChange}%{!s.buying && ' · rent ' + s.rentChange + '%'}</p>}
    {year && <div className="plan-scroll" role="region" tabIndex={0} aria-label="First-year cash flow">
      <table className="plan-table num">
        <thead><tr>{['Month', 'Income', 'Spending', 'Balance', 'Savings'].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
        <tbody>{year.months.filter(r => [1, 3, 6, 12].includes(r.month)).map(r =>
          <tr key={r.month}><th scope="row">{r.month}</th><td>{money(r.income)}</td><td>{money(r.spending)}</td>
            <td>{money(r.balance)}</td><td>{money(r.savings)}</td></tr>)}</tbody>
      </table>
    </div>}
    <p className="plan-note">Data snapshot {formatDate(manifest.builtAt)}{[...sourceIds].map(id => {
      const source = sourceById.get(id);
      return source && <span key={id}> · <a href={source.url} className="link">{source.tableId ?? source.title}</a> ({formatDate(source.retrievedAt)})</span>;
    })} · <Link className="link" to="/sources">Methods</Link></p>
  </section>;
}
