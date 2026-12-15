import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Occupation, Place, WageTable } from '../../types/contract';
import type { JobsSnapshot } from '../../types/jobs';
import type { OutlookTable } from '../../types/outlooks';
import type { RegulationTable } from '../../types/regulation';
import type { VacancyTable } from '../../types/vacancies';
import { useJSON, type Loadable } from '../../data/useJSON';
import { fieldForNoc, occupationProfilePath } from '../../lib/occupationLinks';
import { formatCAD, formatDate, formatNumber, formatPeriod } from '../../lib/format';
import { provinceName } from '../../lib/places';
import { qualityText, statusText } from '../../lib/vacancies';
import { employerRanking, provincialCareers } from '../../model/careers';
import type { TaxYear } from '../../model/payroll';
import { FCR_URL, RecordDetail } from '../occupation/LicensingSection';
import { corePhrase } from '../occupation/OpeningsSection';
import { SectionHeader } from '../ui/SectionHeader';
import { Select } from '../ui/Select';
import { Button, ButtonLink } from '../ui/Button';
import { SourceNote } from '../ui/SourceNote';
import { JOBS_INDEX, possibleRepeats } from './search';
import { useJobsTime } from './useJobsTime';

function VacancyHistory({ role, place }: { role: Occupation; place: Place }) {
  const feed = useJSON<VacancyTable>('vacancies.json');
  const history = feed.data?.occupationHistory;
  const series = history?.byNoc[role.noc];
  if (feed.loading) return <p role="status">Loading survey history…</p>;
  if (!history || !series || feed.error) return <p>Occupation history is unavailable for this selection.</p>;
  return <section className="careers__section">
    <SectionHeader title="Vacancies by quarter" dek="Statistics Canada estimates vacant positions in this exact NOC group. Compare the same quarter a year apart because the survey includes seasonal changes." />
    <div className="careers__cols">
      {[place.province, 'CA'].map(code => {
        const [values, quality] = series[code];
        const peak = Math.max(1, ...values.map(v => v ?? 0));
        return <article key={code}>
          <h3 className="h3">{code === 'CA' ? 'Canada' : provinceName(code)}</h3>
          {history.periods.map((period, i) => {
            const value = values[i];
            const q = quality[i];
            return <div className="careers__period" key={period}>
              <span>{formatPeriod(period)}</span>
              <div className="careers__track" aria-hidden="true">{value !== null && <div style={{ width: (100 * value / peak) + '%' }} />}</div>
              <span title={value === null ? statusText(q === 'F' || q === 'x' ? q : null) ?? undefined : qualityText(q) ?? undefined}>
                {value === null ? '—' : formatNumber(value)} {q === '.' ? '' : q}
              </span>
            </div>;
          })}
        </article>;
      })}
    </div>
    <p className="careers__note">Each area uses its own scale. Estimates round to five positions. Quality runs from A (excellent) through D (acceptable) to E (use with caution). F means too unreliable, x means suppressed and a dash means no published value.</p>
    <SourceNote sourceId={feed.data?.occupationSourceId} period={history.periods[0] + ' to ' + history.periods.at(-1)} />
  </section>;
}

function Licensing({ role, place }: { role: Occupation; place: Place }) {
  const feed = useJSON<RegulationTable>('regulation.json');
  const table = feed.data;
  if (!table) return <p role="status">{feed.error ? 'Licensing information could not be loaded.' : 'Loading licensing rules…'}</p>;
  const records = table.records.filter(r => r.noc === role.noc && r.jurisdiction === place.province);
  return <section className="careers__section">
    <SectionHeader title={'Licensing in ' + provinceName(place.province)}
      dek="Fees and timelines apply to the named steps. Ask the regulator about exemptions, remaining costs and what you can start before moving." />
    {!records.length && <p>We have no verified local rule for this group. Check the <a className="link" href={FCR_URL}>federal credential recognition guide</a> before assuming you may practise.</p>}
    {records.map(rec => {
      const entry = table.occupations.find(o => o.noc === role.noc && o.variant === rec.variant);
      return <article className="lic" key={rec.groupId}>
        <h3 className="h3">{entry?.variantLabel ?? entry?.group ?? role.title}</h3>
        {entry?.note && <p className="careers__note">{entry.note}</p>}
        <RecordDetail table={table} record={rec} />
      </article>;
    })}
    <Link className="link" to={occupationProfilePath(role.noc, place.id) + '#licensing'}>Compare licensing across Canada →</Link>
  </section>;
}

interface MarketProps {
  place: Place;
  role: Occupation;
  occupations: Occupation[];
  wages: Loadable<WageTable>;
  outlooks: Loadable<OutlookTable>;
  year: TaxYear;
  choose: (noc: string) => void;
}

export function CareerMarkets({ place, role, occupations, wages, outlooks, year, choose }: MarketProps) {
  const rows = wages.data && outlooks.data ? provincialCareers(role.noc, wages.data, outlooks.data, year) : null;
  const related = occupations.filter(o => role.relatedNocs?.includes(o.noc));
  return <>
    <section className="careers__section">
      <SectionHeader kicker={'NOC ' + role.noc} title={role.title}
        dek={'Compare provincial and territorial Job Bank medians. Monthly take-home uses ' + year + ' payroll for one earner. Hourly pay assumes 37.5 hours a week for 52 weeks.'}
        actions={<ButtonLink to={occupationProfilePath(role.noc, place.id)}>Occupation profile</ButtonLink>} />
      {!rows ? <p role="status">{wages.loading || outlooks.loading ? 'Loading wages and outlooks…' : 'Pay or outlooks could not be loaded.'}</p> :
        <div className="careers__scroll" tabIndex={0} role="region" aria-label="Pay and outlook by jurisdiction">
          <table>
            <thead><tr><th>Jurisdiction</th><th>Gross / year</th><th>Net / month</th><th>Outlook</th><th>Wage period and method</th></tr></thead>
            <tbody>{rows.map(({ province, annual, monthly, metadata, outlook }) => <tr key={province} className={province === place.province ? 'is-selected' : ''}>
              <th scope="row">{provinceName(province)}</th>
              <td>{formatCAD(annual)}</td><td>{formatCAD(monthly, 2)}</td><td>{outlook ?? '—'}</td>
              <td>{metadata ? formatPeriod(metadata.referencePeriod) + ' · ' + metadata.methodology : '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      <p className="careers__note">PEI and each territory form one economic region. A dash means no verified figure. Wage methods and periods differ, so compare similar entries. Use Cities to see local costs.</p>
      <SourceNote sourceId={wages.data?.sourceId} />
      <SourceNote sourceId={outlooks.data?.sourceId} period={outlooks.data?.edition} />
    </section>
    <VacancyHistory role={role} place={place} />
    <Licensing role={role} place={place} />
    <section className="careers__section">
      <SectionHeader title="Related occupations"
        dek="The official classification directs these roles to other NOC groups. Select one to compare its job prospects and check which qualifications you would need." />
      {related.length === 0 ? <p>No linked NOC groups in this snapshot.</p> : <div className="cluster">
        {related.map(r => <Button size="sm" key={r.noc} onClick={() => { choose(r.noc); document.getElementById('career-views')?.scrollIntoView(); }}>
          {r.title} · {r.noc}
        </Button>)}
      </div>}
      <SourceNote sourceId="statcan-noc-2021-v1.0" />
    </section>
  </>;
}

export function Employers({ role, place }: { role?: Occupation; place: Place }) {
  const feed = useJSON<JobsSnapshot>(JOBS_INDEX);
  const now = useJobsTime(feed.data);
  const [international, setInternational] = useState(false);
  const [local, setLocal] = useState(false);
  const [limit, setLimit] = useState(8);
  const [field, setField] = useState(() => role ? fieldForNoc(role.noc) ??
    (role.examples?.some(s => s.includes('project manager')) ? 'project' : '') : '');
  const [query, setQuery] = useState(() => role && !field ? corePhrase(role.title) : '');
  const area = local ? place.id : '';
  const groups = useMemo(() => employerRanking(feed.data?.postings ?? [], now, { area, international, field, query }),
    [feed.data, now, area, international, field, query]);
  const postings = groups.flatMap(group => group.jobs);
  const repeats = possibleRepeats(postings);
  const retained = postings.filter(p => p.retrievedAt !== feed.data?.checkedAt).length;
  const params = new URLSearchParams();
  if (area) params.set('area', area);
  if (field) params.set('field', field);
  if (international) params.set('international', '1');
  if (query) { params.set('q', query); params.set('titleOnly', '1'); }
  if (!feed.data) return <p role="status">{feed.error ? 'The jobs directory could not be loaded.' : 'Loading employers…'}</p>;
  return <section className="careers__section">
    <SectionHeader title="Employers by posting count"
      dek="Our directory covers selected boards. We group current listings by exact employer name. Titles and fields suggest leads across different NOC groups."
      actions={<ButtonLink to={'/jobs?' + params.toString()}>See matching jobs</ButtonLink>} />
    <div className="careers__cols">
      <Select label="Field of work" value={field} onChange={setField}
        options={[{ value: '', label: 'All fields' }, ...Object.entries(feed.data.fields ?? {}).map(([value, label]) => ({ value, label }))]} />
      <label className="field">
        <span className="field__label label">Job title phrase</span>
        <input type="search" placeholder="All titles" value={query} onChange={e => setQuery(e.target.value)} />
      </label>
    </div>
    <div className="cluster">
      <label><input type="checkbox" checked={local} onChange={e => setLocal(e.target.checked)} /> Only near {place.name}</label>
      <label><input type="checkbox" checked={international} onChange={e => setInternational(e.target.checked)} /> Open to applicants outside Canada</label>
      <Button size="sm" variant="ghost" onClick={() => { setQuery(''); setField(''); setLocal(false); }}>All roles and locations</Button>
    </div>
    <p role="status"><strong>{postings.length} postings · {groups.length} employers.</strong> Checked {formatDate(feed.data.checkedAt)}. {retained} carried over, {repeats.total} possible repeats included.</p>
    {feed.data.failedBoards.length > 0 && <p className="careers__warning">{feed.data.failedBoards.length} boards could not be refreshed.</p>}
    <p className="careers__note">The outside-Canada filter requires explicit hiring or permit-support wording. Check the evidence on each listing. Searching a name in the latest LMIA release can return other businesses. Past decisions establish neither current hiring nor sponsorship.</p>
    <div className="cluster">
      <a className="link" href="https://www.jobbank.gc.ca/findajob/foreign-candidates">Job Bank for foreign candidates ↗</a>
      {role && <Link className="link" to={'/immigration/lmia?nocVersion=2021&occupation=' + role.noc + '&province=' + place.province}>
        LMIA history for NOC {role.noc} in {place.province} →
      </Link>}
    </div>
    {!postings.length && <p>No matches in these boards. Try a different phrase or search all fields.</p>}
    {groups.slice(0, limit).map(({ name, jobs, lmia }) => <div className="careers__employer" key={name}>
      <details>
        <summary>{name} · {jobs.length} {jobs.length === 1 ? 'posting' : 'postings'}</summary>
        <ul>{jobs.map(job => <li key={job.id}>
          <Link className="link" to={'/jobs?job=' + encodeURIComponent(job.id)}>{job.title}</Link>
          {' · '}{job.location}{job.international && ' · Overseas evidence'}{repeats.includes(job) && ' · Possible repeat'}
        </li>)}</ul>
      </details>
      <Link className="link" to={lmia}>Search name in LMIA history →</Link>
    </div>)}
    {groups.length > limit && <Button onClick={() => setLimit(limit + 12)}>More employers</Button>}
  </section>;
}
