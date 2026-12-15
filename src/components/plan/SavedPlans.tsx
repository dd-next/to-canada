import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatCAD, formatDate } from '../../lib/format';
import { compareHref } from '../../lib/state';
import type { Place } from '../../types/contract';
import { type SavedPlan, type Totals } from '../../model/plan';
import { Button } from '../ui/Button';

const measures: [keyof Totals, string][] = [
  ['income', 'Monthly take-home'], ['spending', 'Monthly spending'], ['balance', 'Monthly balance'],
  ['upfront', 'One-time costs'], ['needed', 'Savings needed'], ['lowest', 'Lowest savings'],
  ['third', 'After 3 months'], ['sixth', 'After 6 months'], ['final', 'After 12 months'],
];

export function SavedPlans({ saved, places, load, remove, active }: {
  saved: SavedPlan[]; places: Map<string, Place>; load: (p: SavedPlan) => void; remove: (p: SavedPlan) => void; active: string | null;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const ids = [...new Set(saved.map(p => p.scenario.placeId).filter((id): id is string => !!id && places.has(id)))];
  const city = (plan: SavedPlan) => places.get(plan.scenario.placeId ?? '')?.name ?? 'City unavailable';
  if (!saved.length) return null;
  return <section className="plan-saved plan-section plan-screen" id="saved-plans">
    <h2 className="h2">Saved plans · {saved.length}</h2>
    <p className="plan-note">Loading replaces the current budget, candidate profile, saved jobs, programs and checklist. Save changes first.
      Deleting a plan leaves the current budget, profile and picks available in their tools.</p>
    {saved.map(p => <div key={p.id} className="plan-saved-row">
      <div>
        <strong>{p.name}</strong>{active === p.id && <span className="plan-active"> · Loaded</span>}
        <p>{city(p)} · {p.arrival ? formatDate(p.arrival) : 'Date open'} · {p.scenario.household} in household</p>
        <p className="plan-note">Saved {formatDate(p.savedAt)} · data {formatDate(p.sourceDate)}</p>
      </div>
      {pending === p.id ? <div className="cluster">
        <span>Delete this copy?</span>
        <Button size="sm" variant="accent" onClick={() => { remove(p); setPending(null); }}>Confirm deletion</Button>
        <Button size="sm" onClick={() => setPending(null)}>Cancel</Button>
      </div> : <div className="cluster">
        <Button size="sm" aria-label={'Load ' + p.name} disabled={!places.has(p.scenario.placeId ?? '')}
          onClick={() => { setPending(null); load(p); }}>Load</Button>
        <Button size="sm" variant="ghost" aria-label={'Delete ' + p.name} onClick={() => setPending(p.id)}>Delete</Button>
      </div>}
    </div>)}
    {saved.length > 1 && <>
      <h3 className="h3">Compare saved plans</h3>
      <p className="plan-note">Amounts in CAD at the time of saving. Loading recalculates the report with current data. Missing amounts appear as a dash.</p>
      <div className="plan-scroll" tabIndex={0} role="region" aria-label="Compare saved plans">
        <table className="plan-table num">
          <thead><tr><th scope="col">Measure</th>{saved.map(p => <th scope="col" key={p.id}>{p.name}<br />{city(p)}</th>)}</tr></thead>
          <tbody><tr><th scope="row">Savings on arrival</th>{saved.map(p => <td key={p.id}>{formatCAD(p.scenario.savings, 2)}</td>)}</tr>
            {measures.map(([key, label]) => <tr key={key}><th scope="row">{label}</th>
              {saved.map(p => <td key={p.id}>{formatCAD(p.totals[key], 2)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {ids.length > 1 && <Link className="link" to={compareHref(ids.slice(0, 3))}>Compare {ids.length > 3 ? 'the latest three destinations' : 'these cities'} using the current budget →</Link>}
    </>}
  </section>;
}
