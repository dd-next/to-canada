import { CensusHousing } from './CensusHousing';
import { Link } from 'react-router-dom';
import type { MetricCategory, Place } from '../../types/contract';
import { compareColor, compareShape, type CompareShape } from '../../lib/colors';
import { formatCAD, formatPeriod, formatValue, qualityNotes } from '../../lib/format';
import { CATEGORY_LABELS, CATEGORY_ORDER, type LayerDatum } from '../../lib/layers';
import { runwayShort } from '../budget/BudgetResults';
import { CalcBadge } from '../budget/Provenance';
import { mbmCaveat, rentArea, rentLabel, type ScenarioModel } from '../budget/scenario';
import { ProvenanceBadges, Badge } from '../ui/Badge';
import { MissingValue } from '../ui/EmptyState';
import { IconButton } from '../ui/Button';
import { bestWorst, periodLabel, type Measure } from './measures';

export function ShapeSwatch({ shape, color, size = 14 }: { shape: CompareShape; color: string; size?: number }) {
  const h = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="cmp__swatch">
      {shape === 'circle' && <circle cx={h} cy={h} r={h - 1} fill={color} />}
      {shape === 'square' && <rect x={1.5} y={1.5} width={size - 3} height={size - 3} fill={color} />}
      {shape === 'diamond' && <path d={`M${h} 0.5L${size - 0.5} ${h}L${h} ${size - 0.5}L0.5 ${h}Z`} fill={color} />}
    </svg>
  );
}

const flagWords = (d: LayerDatum) => qualityNotes(d.flags).filter((n) => !n.startsWith('Published as an annual'));

function Cell({ m, d, mark }: { m: Measure; d: LayerDatum | undefined; mark: 'best' | 'worst' | null }) {
  if (!d || d.shown === null || d.obs === null) {
    return (
      <td className="cmp__cell is-missing">
        <MissingValue compact reason={d?.reason ?? 'No observation for this place in the current snapshot'} />
      </td>
    );
  }
  const period = periodLabel(m, d);
  return (
    <td className={['cmp__cell', mark && `is-${mark}`].filter(Boolean).join(' ')}>
      <div className="cmp__val num">
        {formatValue(d.shown, d.shownUnit, m.decimals)}
        {mark && <span className="cmp__mark">{mark === 'best' ? 'Best' : 'Worst'}</span>}
      </div>
      <div className="cmp__sub">
        {period}
        {d.qualifier && <> · {d.qualifier}</>}
        {d.obs.geo.level === 'health_region' && d.obs.bounds && <> · Confidence interval {d.obs.bounds.low}–{d.obs.bounds.high}%</>}
        {d.obs.methodology && <> · {d.obs.methodology}</>}
      </div>
      {d.value === null && d.reason && <div className="cmp__sub">{d.reason}</div>}
      {flagWords(d).length > 0 && <div className="cmp__sub cmp__caution">{flagWords(d).join(' · ')}</div>}
      <ProvenanceBadges obs={{ value: d.shown, flags: d.flags }} />
      {m.calculation && d.calc && (
        <div className="cmp__calc" title={d.calc}>
          <CalcBadge />
          <span className="cmp__sub">{d.calc}</span>
        </div>
      )}
    </td>
  );
}

interface Props {
  places: Place[];
  measures: Measure[];
  /** Budget scenario results, one per place (same order). null = no scenario rows. */
  scenario: { models: ScenarioModel[]; hasSavings: boolean; household: number; unit: string } | null;
  onRemove: (id: string) => void;
}

function ScenarioRows({ places, scenario }: { places: Place[]; scenario: NonNullable<Props['scenario']> }) {
  const { models } = scenario;
  const buying = models[0]?.buying;
  const spend = models.map((m) => (m.result.missingRequiredRecurring.length ? null : m.result.monthlySpending));
  const bal = models.map((m, i) => (spend[i] === null ? null : m.result.monthlyBalance));
  // Scenario totals combine rent and basket vintages/methods. Display the results
  // without a city ranking; underlying observations retain their own provenance.
  const sH = { best: new Set<number>(), worst: new Set<number>() };
  const bH = sH;
  const rowHead = (title: string, sub: string) => (
    <th scope="row" className="cmp__rowhead">
      <span className="cmp__rowtitle">{title}</span>
      <span className="cmp__rowsub">{sub}</span>
      <span className="badges">
        <Badge variant="estimate">Scenario</Badge>
        <CalcBadge />
      </span>
    </th>
  );
  const mk = (set: { best: Set<number>; worst: Set<number> }, i: number) => (set.best.has(i) ? 'best' : set.worst.has(i) ? 'worst' : null);
  return (
    <>
      <tr>
        {rowHead('Monthly spending', `${buying ? 'Ownership' : 'Rent'} + everyday costs for ${scenario.household} ${scenario.household === 1 ? 'person' : 'people'}${buying ? '' : ', ' + scenario.unit.toLowerCase()}`)}
        {places.map((p, i) =>
          spend[i] === null ? (
            <td key={p.id} className="cmp__cell is-missing">
              <MissingValue compact reason={`Enter ${models[i].result.missingRequiredRecurring.join(', ').toLowerCase()} on the Budget page`} />
              {!buying && models[i].rent.value === null && <p className="cmp__sub">{models[i].rent.missingWhy}</p>}
            </td>
          ) : (
            <td key={p.id} className={['cmp__cell', mk(sH, i) && `is-${mk(sH, i)}`].filter(Boolean).join(' ')}>
              <div className="cmp__val num">
                {formatCAD(spend[i], 2)}/mo
                {mk(sH, i) && <span className="cmp__mark">{mk(sH, i) === 'best' ? 'Lowest' : 'Highest'}</span>}
              </div>
              <div className="cmp__sub">
                {buying ? 'Same home costs in each place.' : `${models[i].rent.overridden ? 'Your rent' : rentLabel[models[i].rent.basis]} ${formatCAD(models[i].rent.value)}.`}
                {' '}Sources and periods vary. No ranking.
              </div>
              {!buying && !models[i].rent.overridden && models[i].rent.sourced && <>
                <div className="cmp__sub">{rentArea(models[i].rent.sourced)} · {formatPeriod(models[i].rent.sourced.period)}</div>
                <ProvenanceBadges obs={models[i].rent.sourced} />
              </>}
              <div className="cmp__sub">{mbmCaveat(models[i].mbm, p)}</div>
            </td>
          ),
        )}
      </tr>
      <tr>
        {rowHead('Monthly take-home pay', 'All earners working at initial rates')}
        {models.map((model, i) =>
          <td key={places[i].id} className="cmp__cell">
            {model.inputs.takeHomeMonthly === null ? <MissingValue compact reason="Complete your income in Budget" /> :
              <div className="cmp__val num">{formatCAD(model.inputs.takeHomeMonthly, 2)}/mo</div>}
          </td>)}
      </tr>
      <tr>
        {rowHead('Monthly balance', 'Full take-home pay minus initial spending')}
        {places.map((p, i) =>
          bal[i] === null ? (
            <td key={p.id} className="cmp__cell is-missing">
              <MissingValue compact reason={models[i].inputs.takeHomeMonthly === null ? 'Complete your income in Budget' : `Needs ${models[i].result.missingRequiredRecurring.join(', ').toLowerCase()}`} />
            </td>
          ) : (
            <td key={p.id} className={['cmp__cell', mk(bH, i) && `is-${mk(bH, i)}`].filter(Boolean).join(' ')}>
              <div className="cmp__val num">
                {formatCAD(bal[i], 2)}/mo
                {mk(bH, i) && <span className="cmp__mark">{mk(bH, i) === 'best' ? 'Highest' : 'Lowest'}</span>}
              </div>
            </td>
          ),
        )}
      </tr>
      <tr>
        {rowHead('Savings needed on arrival', 'Covers upfront costs and the deepest shortfall in year one')}
        {models.map(({ year }, i) => <td className="cmp__cell" key={places[i].id}>
          {year ? <>
            <div className="cmp__val num">{formatCAD(year.requiredSavings, 2)}</div>
            {year.lowestSavings !== null && year.lowestSavings < 0 &&
              <p className="cmp__sub cmp__caution">Funding gap of {formatCAD(-year.lowestSavings, 2)}</p>}
          </> : <MissingValue compact reason="Complete your income and required costs in Budget" />}
        </td>)}
      </tr>
      {scenario.hasSavings && [3, 6, 12].map(month => <tr key={month}>
        {rowHead('Savings after ' + month + ' months', 'Includes start months and scheduled changes')}
        {models.map(({ year }, i) => <td className="cmp__cell" key={places[i].id}>
          {year ? <div className="cmp__val num">{formatCAD(year.months[month - 1].savings, 2)}</div> :
            <MissingValue compact reason="Complete your income and required costs in Budget" />}
        </td>)}
      </tr>)}
      {[
        { k: 'runwayNoIncome' as const, t: 'Runway with no income', s: 'Months savings last while job searching' },
        { k: 'runwayWithIncome' as const, t: 'Runway with your income', s: 'Assumes full pay from arrival and constant expenses' },
      ].map((r) => (
        <tr key={r.k}>
          {rowHead(r.t, r.s)}
          {places.map((p, i) => {
            const rw = models[i].result[r.k];
            return rw.kind === 'unknown' ? (
              <td key={p.id} className="cmp__cell is-missing">
                <MissingValue compact reason={`Needs ${rw.missing.map((x) => x.toLowerCase()).join(', ')} — see the Budget page`} />
              </td>
            ) : (
              <td key={p.id} className="cmp__cell">
                <div className="cmp__val num">{runwayShort(rw)}</div>
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}

export function CompareTable({ places, measures, scenario, onRemove }: Props) {
  const groups = CATEGORY_ORDER.map((c) => ({ c, rows: measures.filter((m) => m.category === c && places.some((p) => m.data.get(p.id)?.obs)) }));
  const cols = places.length + 1;
  return (
    <div className="cmp__scroll" role="region" aria-label="Comparison table" tabIndex={0}>
      <table className="cmp">
        <thead>
          <tr>
            <th scope="col" className="cmp__corner">
              <span className="sr-only">Measure</span>
            </th>
            {places.map((p, i) => (
              <th key={p.id} scope="col" className="cmp__colhead">
                <div className="cmp__place">
                  <ShapeSwatch shape={compareShape(i)} color={compareColor(i)} size={16} />
                  <Link to={`/place/${p.id}`} className="cmp__name">
                    {p.name}
                  </Link>
                  <IconButton icon="close" label={`Remove ${p.name}`} size="sm" onClick={() => onRemove(p.id)} />
                </div>
                <div className="cmp__stat">{p.statLabel}</div>
              </th>
            ))}
          </tr>
        </thead>
        <CensusHousing places={places} />
        {groups.map(({ c, rows }) => {
          const showScenario = c === 'cost' && scenario;
          if (!rows.length && !showScenario) {
            if (c === 'climate' || c === 'people' || c === 'immigration')
              return (
                <tbody key={c}>
                  <tr className="cmp__group">
                    <th colSpan={cols}>{CATEGORY_LABELS[c as MetricCategory]}</th>
                  </tr>
                  <tr>
                    <td colSpan={cols} className="cmp__nodata">
                      No {CATEGORY_LABELS[c as MetricCategory].toLowerCase()} data in the current snapshot yet. It will appear here once published.
                    </td>
                  </tr>
                </tbody>
              );
            return null;
          }
          return (
            <tbody key={c} id={c === 'safety' ? 'compare-safety' : undefined}>
              <tr className="cmp__group">
                <th colSpan={cols}>{CATEGORY_LABELS[c]}</th>
              </tr>
              {c === 'safety' && <tr>
                <td colSpan={cols}>
                  <p className="cmp__safety-note">
                    Crime Severity Index (CSI) values reflect police reports. Policing CMAs can differ from census areas.
                    Province and territory values are shared. These figures cannot establish neighbourhood safety.
                    {' '}<Link to="/sources#community-safety" className="link">Methods and limits</Link>
                  </p>
                </td>
              </tr>}
              {rows.map((m) => {
                const cells = places.map((p) => m.data.get(p.id));
                const present = cells.filter((x): x is LayerDatum => !!x);
                const { best, worst, reason } = bestWorst(m.higherIs, cells.length === present.length ? present : []);
                return (
                  <tr key={m.id}>
                    <th scope="row" className="cmp__rowhead">
                      <span className="cmp__rowtitle">{m.shortLabel}</span>
                      {m.description && <span className="cmp__rowsub">{m.description}</span>}
                      {reason && <span className="cmp__rowsub cmp__rowsub--note">{reason}</span>}
                    </th>
                    {places.map((p, i) => (
                      <Cell key={p.id} m={m} d={cells[i]} mark={best.has(p.id) ? 'best' : worst.has(p.id) ? 'worst' : null} />
                    ))}
                  </tr>
                );
              })}
              {showScenario && <ScenarioRows places={places} scenario={scenario!} />}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}
