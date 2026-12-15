import { useState } from 'react';
import { Link } from 'react-router-dom';
import { priorities, rankFamilies, type Priority } from '../../model/family';
import type { CoreData } from '../../data/core';
import { Button } from '../ui/Button';

export default function FamilyCities({ core, choose }: { core: CoreData; choose: (id: string) => void }) {
  const [by, setBy] = useState<Priority>('burden');
  const [minimum, setMinimum] = useState(0);
  const [safer, setSafer] = useState(false);
  const [limit, setLimit] = useState(5);
  const ranked = rankFamilies(core, by, safer, minimum);
  const percentage = (n: number | null | undefined) => n == null ? 'No estimate' : n.toFixed(1) + '%';
  return <section id="family-cities" className="family-section">
    <div className="family-stack">
      <h2 className="h2">Find a city for your family</h2>
      <label className="field">Rank places by
        <select value={by} onChange={e => { setBy(e.target.value as Priority); setLimit(5); }}>
          {Object.entries(priorities).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      <label className="field">Adults with a primary care provider
        <select value={minimum} onChange={e => { setMinimum(Number(e.target.value)); setLimit(5); }}>
          <option value={0}>Any health region</option>
          {[65, 70, 75, 80, 85, 90, 95].map(n => <option key={n} value={n}>At least {n}%</option>)}
        </select>
      </label>
      <label className="family-check">
        <input type="checkbox" checked={safer} onChange={e => { setSafer(e.target.checked); setLimit(5); }} />
        Only policing regions with a Crime Severity Index at or below Canada’s
      </label>
      <p>We rank one published measure at a time. Missing data for your chosen measure or filter exclude a place. Select a city to review its care costs before updating Budget.</p>
      <details>
        <summary>How to read these figures</summary>
        <p>Municipal renter burden and transit commuting come from the 2021 Census and reflect pandemic conditions. Renter burden uses 2020 before-tax income. Compare current housing costs in <Link className="link" to="/find-my-city">Find My City</Link>.</p>
        <p>CIHI’s 2025 regional estimate covers adults. Your family may still have to wait for a doctor. Statistics Canada’s police-reported metropolitan index depends on reporting practices and visitor traffic. It cannot establish neighbourhood safety.</p>
        <p><Link to="/sources" className="link">Sources and methods</Link></p>
      </details>
    </div>
    <div className="family-stack">
      <strong role="status">{ranked.length} of {core.places.length} places match</strong>
      {!ranked.length && <p>Lower the minimum or clear the crime filter to include more places.</p>}
      {ranked.slice(0, limit).map(({ place, burden, transit, provider, safety, value }, i) => <article className="family-row" key={place.id}>
        <div className="family-between">
          <h3 className="h3"><span className="mono">{i + 1} </span><Link to={'/place/' + place.id}>{place.name}, {place.province}</Link></h3>
          <strong>{percentage(value)}</strong>
        </div>
        <p>Rent burden {percentage(burden)} · Transit {percentage(transit)}</p>
        <p>Primary care {percentage(provider?.provider)}{provider && ' · ' + provider.name}{provider?.caution && ' · Use with caution'}</p>
        {safer && safety && <p>{safety.area} · {safety.year} CSI {safety.overall} · Canada {safety.canada}</p>}
        <button className="link" onClick={() => choose(place.id)}>Review {place.name} costs</button>
      </article>)}
      {ranked.length > limit && <Button onClick={() => setLimit(limit + 5)}>Show more places</Button>}
    </div>
  </section>;
}
