import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useJSON } from '../../data/useJSON';
import { formatDate, formatNumber } from '../../lib/format';
import { checkedAt, isStale } from '../../lib/ircc';
import { normalize, provinceName } from '../../lib/places';
import { RURAL_EMPLOYERS, type Candidate } from '../../model/immigrationExplorer';
import type { Occupation, ProgramRecord } from '../../types/contract';
import type { IRCCUpdatesFeed } from '../../types/updates';
import { Button } from '../ui/Button';
import { Select } from '../ui/Select';
import { JOB_LABEL, STATUS_LABEL } from './ProgramCard';

interface Citation { url: string; checked: string; edition: string | null }
interface EmployerList extends Citation { program: string; area: string; names: string[] }
interface Draw {
  date: string;
  focus: string;
  criteria: string | null;
  score: number | null;
  invitations: string;
}
interface ProvincialData {
  rounds: (Citation & { province: string; rows: Draw[] })[];
  targets: Citation & { groups: Record<string, string[]> };
}

function CitationLine({ source, label }: { source: Citation; label: string }) {
  return <p className="iex-note"><a href={source.url} target="_blank" rel="noreferrer">{label}</a>
    {' · '}{source.edition ? 'Published edition ' + formatDate(source.edition) : 'Edition date unavailable'}
    {' · '}Checked {formatDate(source.checked)}</p>;
}

function Search({ label, value, change }: { label: string; value: string; change: (q: string) => void }) {
  return <label className="field"><span className="field__label">{label}</span>
    <input className="iex-input" type="search" value={value} onChange={e => change(e.target.value)} /></label>;
}

export function Nominees({ programs, candidate, choose }: {
  programs: ProgramRecord[]; candidate: Candidate; choose: (id: string) => void;
}) {
  const entries = programs.filter(p => p.category === 'provincial_nominee' && p.jurisdiction !== 'federal');
  const [pair, setPair] = useState(['ab-aaip-opportunity', 'bc-pnp-skilled-worker']);
  if (!entries.length) return <p role="status">Provincial program records unavailable.</p>;
  return <>
    <p className="iex-note">Review {entries.length} provincial and territorial program records, including individual streams. Intake and job requirements vary. Québec runs its <Link to="/immigration/programs?group=quebec">own system</Link>.</p>
    <div className="iex-pair">
      {pair.map((id, index) => {
        const p = entries.find(item => item.id === id) ?? entries[index];
        if (!p) return null;
        const closed = p.status?.value === 'closed' || p.status?.value === 'paused';
        const noOffer = candidate.offer === 'none' && p.jobOfferRequired === 'yes';
        return <article className="iex-panel iex-stack" key={index}>
          <Select label={'PNP option ' + (index + 1)} value={p.id}
            options={entries.map(item => ({ value: item.id, label: item.jurisdiction + ' · ' + item.name, disabled: pair[1 - index] === item.id }))}
            onChange={v => setPair(pair.map((key, i) => i === index ? v : key))} />
          <h3 className="h3">{p.name}</h3>
          <p>{p.audience}</p>
          <p><strong>{JOB_LABEL[p.jobOfferRequired]}</strong>
            {noOffer && ' · Your profile has no offer. Review any exceptions with the province.'}</p>
          <ul>{p.majorConditions.map(item => <li key={item}>{item}</li>)}</ul>
          <p className="iex-note"><a href={p.officialUrl} target="_blank" rel="noreferrer">Official requirements</a> · Checked {formatDate(p.lastChecked)}</p>
          {p.status ? <p className="iex-note">
            <a href={p.status.sourceUrl} target="_blank" rel="noreferrer">{STATUS_LABEL[p.status.value]}</a> · {formatDate(p.lastChecked)}. {p.status.note}
          </p> : <p className="iex-note">No verified intake status. Confirm with the province or territory.</p>}
          {!closed && <Button size="sm" aria-pressed={candidate.chosen === id} onClick={() => choose(p.id)}>
            {candidate.chosen === p.id ? 'Selected for your plan' : 'Select this pathway'}</Button>}
        </article>;
      })}
    </div>
  </>;
}

function OccupationPriorities({ source, noc, occupations }: {
  source: ProvincialData['targets']; noc: string | null; occupations: Occupation[];
}) {
  const groups = Object.entries(source.groups);
  const group = groups.find(([, codes]) => noc && codes.includes(noc));
  return <details className="iex-details">
    <summary>BC priority occupations {noc && ('· NOC ' + noc + (group ? ' in ' + group[0] : ' outside this list'))}</summary>
    <div className="iex-stack">
      <p>BC identifies these groups for targeted selection. This snapshot cannot establish the exact list at an earlier draw or guarantee future demand.</p>
      <p className="iex-note">Check the BC registry for care aides, ECE certification for early childhood educators, French and public K–12 employment for teachers, and SkilledTradesBC certification or apprenticeship registration for construction.</p>
      <CitationLine source={source} label="BC selection of workers" />
      {groups.map(([sector, codes]) => <details key={sector} className="iex-details">
        <summary>{sector} · {codes.length}</summary>
        <ul>{codes.map(code => <li key={code}>
          <Link to={'/jobs/occupation/' + code}>{code} {occupations.find(o => o.noc === code)?.title}</Link>
        </li>)}</ul>
      </details>)}
    </div>
  </details>;
}

export function ProvincialHistory({ noc, occupations }: { noc: string | null; occupations: Occupation[] }) {
  const snapshot = useJSON<ProvincialData>('provincial-draws.json');
  const feed = useJSON<IRCCUpdatesFeed>('updates.json');
  const [province, setProvince] = useState('BC');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(6);
  const local = snapshot.data?.rounds.find(r => r.province === province);
  const sourceId = province === 'PE' ? 'pei-eoi-draws' : province === 'NL' ? 'nl-ita-updates' : null;
  const source = feed.data?.sources.find(s => s.id === sourceId);
  const draws: Draw[] = sourceId ? (feed.data?.entries ?? [])
    .filter(item => item.type === 'provincial_draw' && item.sourceId === sourceId)
    .map(item => ({ date: item.publishedAt, focus: item.title.split(' — ')[0], criteria: item.description ?? null,
      invitations: '', score: null })).sort((a, b) => b.date.localeCompare(a.date)) : local?.rows ?? [];
  const subset = draws.filter(d => normalize([d.date, d.focus, d.criteria].join(' ')).includes(normalize(query.trim())));
  const data = sourceId ? feed : snapshot;
  return <>
    <div className="iex-pair">
      <Select label="Draw province" value={province} options={['BC', 'AB', 'PE', 'NL'].map(value => ({ value, label: provinceName(value) }))}
        onChange={v => { setProvince(v); setQuery(''); setLimit(6); }} />
      <Search label="Filter by sector, stream or date" value={query} change={q => { setQuery(q); setLimit(6); }} />
    </div>
    {sourceId ? source && <p className="iex-note"><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>
      {' · '}Last successful feed check {checkedAt(source.lastSuccessfulCheckAt)}.
      {source.manualCheck && <> Manual review {checkedAt(source.manualCheck.capturedAt)} · {source.manualCheck.count} rounds.</>}
      {source.status === 'failed' && <strong> {source.error?.includes('browser verification')
        ? 'PEI requested browser verification. Showing previously verified draws.' : 'Latest check failed.'}</strong>}
      {isStale(source) && <strong> Recent rounds or corrections may be missing.</strong>}
    </p> : local && <CitationLine source={local} label={province === 'AB' ? 'Alberta worker draws' : 'BC Skills Immigration invitations'} />}
    {data.loading ? <p role="status">Loading draw groups…</p> : data.error || !draws.length ? <p role="alert">No draw data available.</p> : <>
      <p className="iex-note" role="status">{subset.length} of {draws.length} groups · {formatDate(draws.at(-1)?.date)} – {formatDate(draws[0].date)}.
        {' '}Provincial scores use different scales from CRS. A dash means no score is supplied for that group.</p>
      {subset.length > 0 && <table className="data-table iex-table">
        <thead><tr><th scope="col">Date and focus</th><th scope="col" className="n">Min. score</th>
          {!sourceId && <th scope="col" className="n">Invited</th>}</tr></thead>
        <tbody>{subset.slice(0, limit).map((row, i) => <tr key={i}>
          <th scope="row">{formatDate(row.date)} · {row.focus}{row.criteria && <small>{row.criteria}</small>}</th>
          <td className="n">{row.score ?? '—'}</td>{!sourceId && <td className="n">{row.invitations}</td>}
        </tr>)}</tbody>
      </table>}
      {limit < subset.length && <Button size="sm" onClick={() => setLimit(limit + 12)}>Show more draw groups</Button>}
    </>}
    {province === 'BC' && snapshot.data && <OccupationPriorities source={snapshot.data.targets} noc={noc} occupations={occupations} />}
  </>;
}

export function Employers({ programs }: { programs: ProgramRecord[] }) {
  const directory = useJSON<EmployerList[]>('designated-employers.json');
  const [program, setProgram] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(8);
  const lists = directory.data ?? [];
  const selected = lists.filter(list => !program || list.program === program);
  const results = selected.flatMap(list => list.names.filter(name => normalize(name).includes(normalize(query.trim())))
    .map(name => ({ name, list })));
  const more = programs.flatMap(p => (p.links ?? [])
    .filter(l => /designated employers|provincial employer/i.test(l.label) && !lists.some(list => list.url === l.url))
    .map(l => ({ id: p.id, label: p.name + ' · ' + l.label, url: l.url, date: p.lastChecked })));
  const location = (list: EmployerList) => (list.program.startsWith('rcip-') ? 'RCIP pilot' : list.program.split('-')[0].toUpperCase()) + ' · ' + list.area;
  return <>
    <p>Designation does not promise a vacancy, a recommendation or an invitation. Check current status and apply to advertised jobs only. A past LMIA is a separate record.</p>
    <p className="iex-note">RCIP entries below cover the pilot only. For the permanent program starting January 1, 2027, <a href={RURAL_EMPLOYERS} target="_blank" rel="noreferrer">choose one of 14 communities and verify its employer list</a>.</p>
    {directory.loading ? <p role="status">Loading employer lists…</p> : !lists.length ? <p role="alert">Employer lists unavailable.</p> : <>
      <div className="iex-pair">
        <Select label="Program and area" value={program} onChange={v => { setProgram(v); setLimit(8); }}
          options={[{ value: '', label: 'All indexed lists' }, ...lists.map(list => ({ value: list.program, label: location(list) }))]} />
        <Search label="Search designated employers" value={query} change={q => { setQuery(q); setLimit(8); }} />
      </div>
      <p className="iex-note" role="status">{formatNumber(results.length)} matching listings. An employer can appear in more than one program. Only the lists below are indexed.</p>
      <ul className="iex-directory">{results.slice(0, limit).map(({ name, list }) =>
        <li key={list.program + name}>{name}
          <a href={list.url} target="_blank" rel="noreferrer">{location(list)} · {formatDate(list.edition ?? list.checked)}{!list.edition && ' check'}</a>
        </li>)}</ul>
      {limit < results.length && <Button size="sm" onClick={() => setLimit(limit + 20)}>Show more employers</Button>}
      {selected.map(list => {
        const entry = programs.find(p => p.id === list.program);
        return <div key={list.program}>
          <CitationLine source={list} label={location(list) + ' · ' + formatNumber(list.names.length)} />
          {entry && <p className="iex-note"><Link to={'/immigration/programs?program=' + list.program}>
            {entry.status ? STATUS_LABEL[entry.status.value] + ' as of ' + formatDate(entry.lastChecked) : 'Confirm local intake'}
          </Link>{entry.status?.note && ' · ' + entry.status.note}</p>}
        </div>;
      })}
    </>}
    <details className="iex-details"><summary>Other official employer directories</summary>
      <ul>{more.map(link => <li key={link.id}><a href={link.url} target="_blank" rel="noreferrer">{link.label}</a> · {formatDate(link.date)}</li>)}</ul>
      <p><Link to="/immigration/programs?group=community">Check all community boundaries and intake notices</Link></p>
    </details>
  </>;
}
