import type { FirstYear } from '../../model/firstYear';
import type { BudgetResult, Runway } from '../../model/budget';
import { formatCAD, formatNumber, formatPercent } from '../../lib/format';
import { OriginBadge } from './Provenance';

const LINE_COLORS = [
  'var(--budget-line-1)', 'var(--budget-line-2)', 'var(--budget-line-3)', 'var(--budget-line-4)',
  'var(--budget-line-5)', 'var(--budget-line-6)', 'var(--budget-line-7)', 'var(--budget-line-8)',
  'var(--budget-line-9)', 'var(--budget-line-10)', 'var(--budget-line-11)',
];

export function formatMonths(m: number): string {
  if (m > 120) return 'more than 10 years';
  if (m >= 24) return `about ${formatNumber(m / 12, 1)} years`;
  return `${formatNumber(m, 1)} ${Math.abs(m - 1) < 0.05 ? 'month' : 'months'}`;
}

const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Plain-language sentence for a runway. */
export function runwaySentence(r: Runway, kind: 'noIncome' | 'withIncome', ctx: { spending: number; income: number | null }): string {
  switch (r.kind) {
    case 'months':
      return kind === 'noIncome'
        ? `With no income, your savings after one-time costs would last ${formatMonths(r.months)}.`
        : `Your spending is ${formatCAD(ctx.spending - (ctx.income ?? 0), 2)} a month more than your income, so your savings after one-time costs would last ${formatMonths(r.months)}.`;
    case 'not_drawn':
      return kind === 'noIncome'
        ? 'No monthly spending is entered, so savings are not drawn down.'
        : 'Your take-home income covers your monthly spending, so your savings are not drawn down.';
    case 'exhausted':
      return 'No savings remain after arrival costs. Check the amount needed up front.';
    case 'unknown':
      return `Add ${list(r.missing.map((m) => m.toLowerCase()))} to see this.`;
  }
}

/** Short runway value for tables ("4.2 months", "Not drawn", "None"). */
export function runwayShort(r: Runway): string {
  switch (r.kind) {
    case 'months':
      return formatMonths(r.months);
    case 'not_drawn':
      return 'Savings not drawn';
    case 'exhausted':
      return 'No savings left';
    case 'unknown':
      return '—';
  }
}

interface Props {
  result: BudgetResult;
  year: FirstYear | null;
  income: number | null;
  savings: number | null;
  placeName: string | null;
}

function Big({ label, value, tone, hint }: { label: string; value: string; tone?: 'bad'; hint?: string }) {
  return (
    <div className={['bres__stat', tone === 'bad' && 'is-bad'].filter(Boolean).join(' ')}>
      <div className="label">{label}</div>
      <div className={['bres__num', 'num', value.length > 10 && 'is-long'].filter(Boolean).join(' ')}>{value}</div>
      {hint && <p className="bres__hint">{hint}</p>}
    </div>
  );
}

/** Live results. The summary region is aria-live so changes are announced as inputs change. */
export function BudgetResults({ result, year, income, savings, placeName }: Props) {
  const r = result;
  const balance = r.monthlyBalance;
  const required = r.missingRequiredRecurring;
  const missingLabels = required.map(label => label === 'Monthly tuition reserve' ? 'first-year tuition for the monthly tuition reserve' : label.toLowerCase());
  const missingMonthly = required.length ? `Enter ${list(missingLabels)} to complete the total.` : undefined;
  const incomplete = r.missingRecurring.length > 0;
  const subtotalNote = incomplete ? `Percentages are shares of known monthly spending. ${missingMonthly ?? `Missing amounts include ${list(r.missingRecurring.map(label => label.toLowerCase()))}.`}` : undefined;
  const missingArrival = r.missingOneTime.length ? `Complete ${list(r.missingOneTime.map(x => x.toLowerCase()))} to see the total.` : undefined;
  const shortfall = r.savingsAfterArrival !== null && r.savingsAfterArrival < 0;
  return (
    <div className="bres">
      <div className="bres__live" aria-live="polite" aria-atomic="false">
        <div className="bres__grid">
          <Big
            label={incomplete && !missingMonthly ? 'Known monthly subtotal' : 'Monthly spending'}
            value={missingMonthly ? '—' : formatCAD(r.monthlySpending, 2)}
            hint={missingMonthly ?? (r.missingRecurring.length ? `Incomplete — no amount for ${list(r.missingRecurring.map((m) => m.toLowerCase()))}.` : `Take-home pay needed to break even each month is ${formatCAD(r.monthlySpending, 2)}.`)}
          />
          <Big
            label="Monthly balance"
            value={balance === null ? '—' : formatCAD(balance, 2)}
            tone={balance !== null && balance < 0 ? 'bad' : undefined}
            hint={balance === null ? (missingMonthly ?? 'Enter your take-home income to see income minus spending.') : 'At full pay, before any month 7 changes.'}
          />
          <Big label="One-time arrival costs" value={r.oneTimeTotal === null ? '—' : formatCAD(r.oneTimeTotal, 2)} hint={missingArrival ?? (r.oneTimeTotal === 0 ? 'None entered.' : undefined)} />
          <Big
            label="Savings after arrival"
            value={r.savingsAfterArrival === null ? '—' : formatCAD(r.savingsAfterArrival, 2)}
            tone={shortfall ? 'bad' : undefined}
            hint={
              savings === null
                ? 'Enter your savings on arrival.'
                : missingArrival ? missingArrival : shortfall
                  ? `One-time costs are ${formatCAD(-r.savingsAfterArrival!, 2)} more than your savings.`
                  : 'Savings minus one-time costs.'
            }
          />
        </div>
        <div className="bres__runways">
          <div className="bres__runway">
            <a href="#cashflow-title" className="label">First year with your start dates ↓</a>
            {year && <>
              <p className="bres__sentence">{formatCAD(year.requiredSavings, 2)} needed on arrival</p>
              {year.finalSavings !== null && <p className="bres__note">After 12 months · {formatCAD(year.finalSavings, 2)}</p>}
              {year.lowestSavings !== null && year.lowestSavings < 0 && <p className="bres__gap">Shortfall of up to {formatCAD(-year.lowestSavings, 2)}</p>}
            </>}
          </div>
          <div className="bres__runway">
            <p className="label">Runway with no income</p>
            <p className="bres__sentence">{runwaySentence(r.runwayNoIncome, 'noIncome', { spending: r.monthlySpending, income })}</p>
            <p className="bres__note">A job-search scenario: nothing earned, spending as entered.</p>
          </div>
          <div className="bres__runway">
            <p className="label">Runway if paid in full from arrival</p>
            <p className="bres__sentence">{runwaySentence(r.runwayWithIncome, 'withIncome', { spending: r.monthlySpending, income })}</p>
          </div>
        </div>
      </div>

      <section className="bres__breakdown" aria-label="Where the monthly money goes">
        <h3 className="label">Where each month goes{placeName ? ` in ${placeName}` : ''}</h3>
        {subtotalNote && <p className="bres__note">{subtotalNote}</p>}
        {r.breakdown.length === 0 ? (
          <p className="bres__empty">{incomplete ? 'Monthly lines will appear here as you enter them.' : 'All monthly costs are zero.'}</p>
        ) : (
          <>
            <div className="bbar" role="img" aria-label={`${incomplete ? 'Known monthly subtotal' : 'Monthly spending'} of ${formatCAD(r.monthlySpending, 2)}. ${r.breakdown.slice(0, 4).map((b) => `${b.label} ${formatPercent(b.share * 100, 0)}`).join(', ')}${r.breakdown.length > 4 ? ' and others' : ''}. ${subtotalNote ?? ''}`}>
              {r.breakdown.map((b, i) => (
                <span key={b.id} className="bbar__seg" style={{ width: `${Math.max(b.share * 100, 0.4)}%`, background: LINE_COLORS[i % LINE_COLORS.length] }} title={`${b.label}: ${formatCAD(b.amount, 2)}`} />
              ))}
            </div>
            <table className="data-table bbar__table">
              <caption className="sr-only">{incomplete ? 'Known monthly spending by line' : 'Monthly spending by line'}</caption>
              <thead>
                <tr>
                  <th scope="col">Line</th>
                  <th scope="col" className="n">
                    Per month
                  </th>
                  <th scope="col" className="n">
                    {incomplete ? 'Share of known subtotal' : 'Share'}
                  </th>
                  <th scope="col">Basis</th>
                </tr>
              </thead>
              <tbody>
                {r.breakdown.map((b, i) => (
                  <tr key={b.id}>
                    <th scope="row">
                      <span className="bbar__sw" style={{ background: LINE_COLORS[i % LINE_COLORS.length] }} aria-hidden="true" />
                      {b.label}
                    </th>
                    <td className="n">{formatCAD(b.amount, 2)}</td>
                    <td className="n">{formatPercent(b.share * 100, 0)}</td>
                    <td>
                      <OriginBadge origin={b.origin} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{incomplete ? 'Known monthly subtotal' : 'Total'}</th>
                  <td className="n">{formatCAD(r.monthlySpending, 2)}</td>
                  <td className="n">100%</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </>
        )}
      </section>
    </div>
  );
}
