import { useState } from 'react';
import map from '../../data/family-schools.json';
import type { Place } from '../../types/contract';

const boards = [...map.districts.map(({ id, name }) => ({ id, name })),
  { id: 93, name: 'Conseil scolaire francophone' }].sort((a, b) => a.name.localeCompare(b.name, 'en'));

function localBoard(place: Place) {
  if (place.province !== 'BC') return 39;
  const area = place.id === 'abbotsford-mission' ? 'Abbotsford' : place.name;
  const counts = new Map<number, number>();
  for (const school of map.schools) {
    if (school.area === area && school.district !== 93) {
      counts.set(school.district, (counts.get(school.district) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 39;
}

export default function SchoolsMap({ place }: { place: Place }) {
  const [board, setBoard] = useState(() => localBoard(place));
  const [selected, select] = useState<number | null>(null);
  const [closeUp, zoom] = useState(false);
  const schools = map.schools.filter(row => row.district === board);
  const chosen = selected === null ? null : schools[selected];
  const label = boards.find(row => row.id === board)!.name;
  const xs = schools.map(s => s.x);
  const ys = schools.map(s => s.y);
  const centreX = chosen && closeUp ? chosen.x : (Math.min(...xs) + Math.max(...xs)) / 2;
  const centreY = chosen && closeUp ? chosen.y : (Math.min(...ys) + Math.max(...ys)) / 2;
  const width = chosen && closeUp ? 4200 : Math.max(5000, 1.16 * (Math.max(...xs) - Math.min(...xs)),
    1.74 * (Math.max(...ys) - Math.min(...ys)));
  const radius = width / 130;
  const box = [centreX - width / 2, centreY - width / 3, width, width * 2 / 3];
  return <div className="family-stack">
    <div className="family-pair">
      <label className="field">District or board
        <select value={board} onChange={e => { setBoard(Number(e.target.value)); select(null); zoom(false); }}>
          {boards.map(item => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
        </select>
      </label>
      <label className="field">Public school
        <select value={selected ?? ''} onChange={e => { select(e.target.value === '' ? null : Number(e.target.value)); zoom(false); }}>
          <option value="">All {schools.length} mapped schools</option>
          {schools.map((s, i) => <option value={i} key={i}>{s.name}{s.area && ' · ' + s.area}</option>)}
        </select>
      </label>
    </div>
    <figure>
      <svg className="family-map" viewBox={box.join(' ')} role="img" aria-label={`${label} · ${schools.length} mapped schools. Use the school list to select a point.`}>
        {map.districts.map(d => <path key={d.id} d={d.path} fillRule="evenodd" vectorEffect="non-scaling-stroke"
          fill={board === d.id ? 'var(--positive-tint)' : 'var(--paper-3)'} stroke="var(--hair-2)">
          <title>{d.name} · District {d.id}</title>
        </path>)}
        {schools.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={radius} className="family-marker" onClick={() => select(i)}>
          <title>{s.name} · {s.level}</title>
        </circle>)}
        {chosen && <circle cx={chosen.x} cy={chosen.y} r={radius * 1.9} className="family-selected" pointerEvents="none" />}
      </svg>
      <figcaption className="family-map-note">
        <span>{label} · {board === 93 ? 'Francophone board across districts' : 'District shaded in green'}</span>
        <span>Map width {(width / 1000).toFixed(1)} km</span>
      </figcaption>
    </figure>
    <div aria-live="polite">
      {chosen ? <><strong>{chosen.name}</strong> · {chosen.level}{chosen.area && ' · ' + chosen.area}{' '}
        <button className="link" onClick={() => zoom(!closeUp)}>{closeUp ? 'Show all schools' : 'Zoom to school'}</button></>
        : 'Choose a school on the map or from the list to inspect its location.'}
    </div>
    <details>
      <summary>Map coverage and sources</summary>
      <p>The starting district is the most frequent geographic board among mapped schools with the same locality name, or Vancouver for the preview. Confirm the school and attendance area for your address with the board.</p>
      <p>{map.schools.length.toLocaleString('en-CA')} standard public schools, updated {map.updated}. We excluded {map.omissions.missing} missing locations and {map.omissions.outside} points outside their listed district. The {map.districts.length} geographic boundaries are simplified. Board 93 has no separate polygon.</p>
      <p>Contains information licensed under the <a className="link" href="https://www2.gov.bc.ca/gov/content?id=A519A56BC2BF44E4A008B33FCF527F61">Open Government Licence – British Columbia</a>.
        {' '}<a className="link" href="https://catalogue.data.gov.bc.ca/dataset/bc-schools-k-12-with-francophone-indicators">K–12 schools</a>
        {' · '}<a className="link" href="https://catalogue.data.gov.bc.ca/dataset/school-districts-of-bc">Districts</a> · Retrieved {map.sources[1].retrieved}.</p>
    </details>
  </div>;
}
