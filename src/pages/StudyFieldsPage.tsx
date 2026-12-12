import { usePageTitle } from '../lib/hooks';
import { studyReviewCurrent } from '../lib/studyReview';
import { useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useExplorer } from '../data/explorer';
import { RelatedOccupations } from '../components/study/DetailedFields';
import { useJSON } from '../data/useJSON';
import { formatDate, formatNumber } from '../lib/format';
import { useUrlState } from '../lib/state';
import { OccupationFinder } from '../components/jobs/OccupationFinder';
import { LicensingLookup } from '../components/occupation/LicensingLookup';
import { OccupationStudy } from '../components/study/OccupationStudy';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import type { Occupation } from '../types/contract';
import type { FieldDirectory, FieldWindow, PolicyClaim } from '../types/study';
import '../styles/study.css';

const pageSize = 20;
const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const statement2026 = 'For 2026, we won’t add or remove any eligible fields of study.';
const officialFieldUrl = 'https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/after-graduation/eligibility/field-of-study.html';

function Condition({ text, windows }: { text: string; windows: FieldWindow[] | null }) {
  if (!windows?.length) return <>{text}</>;
  const parts = text.split(/(?=\b(?:Before|After) [A-Z][a-z]+ \d{1,2}, \d{4})/);
  if (parts.length !== windows.length + 1) return <>{text}</>;
  return <>{parts[0]}<ul>{parts.slice(1).map((part, i) => <li key={i}><time dateTime={windows[i].date}>{part.trim()}</time></li>)}</ul></>;
}

export default function StudyFieldsPage() {
  const title = 'Fields of study for a PGWP';
  usePageTitle(title);
  const directory = useJSON<FieldDirectory>('study/pgwp-fields.json');
  const policies = useJSON<PolicyClaim[]>('study/policies.json');
  const occupations = useJSON<Occupation[]>('occupations.json');
  const { sourceById, placeById, places } = useExplorer();
  const [params, update] = useUrlState();
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const query = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const noc = params.get('noc') ?? '';
  const occupation = occupations.data?.find(o => o.noc === noc);
  const place = placeById.get(params.get('place') ?? '');
  const context = new URLSearchParams();
  if (occupation) context.set('noc', occupation.noc);
  if (place) context.set('place', place.id);
  const claim = policies.data?.find(p => p.id === 'field');
  const fieldUrl = sourceById.get(directory.data?.sourceId ?? 'ircc-pgwp-fields')?.url ?? officialFieldUrl;
  const reviewed = claim && studyReviewCurrent(claim) && directory.data?.sourceUpdated === claim.sourceUpdated;
  const rows = useMemo(() => {
    const q = normalize(query);
    const compact = q.replace('.', '');
    return (directory.data?.rows ?? []).filter(row => (!category || row.category === category) &&
      (!q || [row.title, row.category, row.cip].some(v => normalize(v).includes(q)) ||
        (/^\d+$/.test(compact) && row.cip.replace('.', '').startsWith(compact))));
  }, [directory.data, query, category]);
  const selectedField = rows[0]?.subseries?.code;
  const oneField = selectedField && rows.every(r => r.subseries?.code === selectedField);
  const categories = [...new Set(directory.data?.rows.map(r => r.category) ?? [])].sort();
  const codes = new Set(rows.map(r => r.cip)).size;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.get('page') ?? '', 10) || 1));
  const turn = (next: number) => {
    update({ page: next === 1 ? null : next });
    resultHeading.current?.focus();
    resultHeading.current?.scrollIntoView({ block: 'start' });
  };
  return <div className="page study">
    <SectionHeader level={1} title={title}
      dek="Ask your school for your program’s six-digit Classification of Instructional Programs (CIP) code. Look it up in IRCC’s published list and check the rules for your application dates." />
    <div className="study-actions"><a href="#fields-table">Search the field list</a><a href="#by-occupation">Browse by occupation</a></div>
    {reviewed && <aside className="study-guidance">
      <p>{claim.text}</p>
      {claim.quotes.includes(statement2026) && <p>IRCC states, “{statement2026}”</p>}
      <p className="study-version"><a href={claim.url}>IRCC field requirement</a> · Page updated {formatDate(claim.sourceUpdated)} · Guidance checked {formatDate(claim.checkedAt)}</p>
    </aside>}
    {!reviewed && (policies.error || (policies.data && directory.data)) && <p className="study-note">Check the current field requirement and application dates with <a href={fieldUrl}>IRCC</a>.</p>}
    <section id="by-occupation" className="study-block" aria-labelledby="by-occupation-h">
      <h2 className="h2" id="by-occupation-h">By occupation</h2>
      <Select label="Campus area for school and licensing links" value={place?.id ?? ''} onChange={v => update({ place: v || null })}
        options={[{ value: '', label: 'All places' }, ...places.map(p => ({ value: p.id, label: p.name + ', ' + p.province })).sort((a,b) => a.label.localeCompare(b.label))]} />
      <OccupationFinder occupations={occupations.data} loading={occupations.loading} error={occupations.error} selectedNoc={noc}
        label="Find an occupation" hint="See which fields people in this occupation studied in the 2021 Census." onChange={v => update({ noc: v, q: null, category: null, page: null })} />
      {noc && occupations.data && !occupation && <EmptyState title="Occupation code unavailable">Choose a five-digit NOC from the list.</EmptyState>}
      {occupation && <LicensingLookup key={place?.id} province={place?.province} placeId={place?.id} noc={occupation.noc} />}
      {occupation && <OccupationStudy occupation={occupation} directory={directory} place={place} />}
    </section>
    <section id="fields-table" className="study-block" aria-labelledby="fields-table-h">
      <h2 className="h2" id="fields-table-h">IRCC field list</h2>
      <p className="study-version"><a href={fieldUrl}>IRCC field table</a>{directory.data && <> · Updated {formatDate(directory.data.sourceUpdated)}. A code can appear in more than one category.</>}</p>
      <div className="study-filters">
        <label className="field"><span className="field__label label">Search fields</span>
          <input type="search" value={query} placeholder="CIP code, title or category" onChange={e => update({ q: e.target.value || null, page: null }, { replace: true })} /></label>
        <Select label="Category" value={category} onChange={v => update({ category: v || null, page: null })}
          options={[{ value: '', label: 'All categories' }, ...categories.map(v => ({ value: v, label: v })),
            ...(category && !categories.includes(category) ? [{ value: category, label: category + ' (unavailable)' }] : [])]} />
      </div>
      {directory.loading && <p role="status">Loading the IRCC field list…</p>}
      {directory.error && <EmptyState title="IRCC field list could not be loaded">Reload the page to try again.</EmptyState>}
      {directory.data && <>
        <div className="study-results"><h3 className="h3" ref={resultHeading} tabIndex={-1} aria-live="polite">
          {formatNumber(codes)} {codes === 1 ? 'distinct code' : 'distinct codes'} · {formatNumber(rows.length)} {rows.length === 1 ? 'row' : 'rows'}</h3>
          {(query || category) && <Button variant="ghost" size="sm" onClick={() => update({ q: null, category: null, page: null })}>Clear field filters</Button>}
        </div>
        {oneField && occupations.data && <RelatedOccupations field={selectedField} occupations={occupations.data} place={place} />}
        {!!rows.length && <p className="study-note">School links open a directory by location. IRCC does not identify which campus offers each CIP code. Confirm the program with the school. Tuition and earnings describe larger published groups.</p>}
        {rows.length ? <div className="study-table-wrap" role="region" aria-label="Official field list" tabIndex={0}>
          <table className="data-table study-field-table" aria-describedby="field-dates"><thead><tr>
            <th scope="col">CIP code and title</th><th scope="col">IRCC category</th><th scope="col">Study permit application</th><th scope="col">PGWP application</th>
          </tr></thead><tbody>{rows.slice((page - 1) * pageSize, page * pageSize).map((r, i) => <tr key={i}>
            <th scope="row"><span className="mono">{r.cip}</span><br/>{r.title}
              <small>{r.subseries ? r.subseries.code + ' · ' + r.subseries.title : 'CIP 2021 classification match unavailable'}</small>
              <small><Link to={'/study/costs?' + context + '&field=' + r.cip + (place ? '&province=' + place.province : '')}>Tuition and graduate earnings</Link>
              {' · '}<Link to={'/study/schools?' + context + '&field=' + r.cip}>Find schools</Link>
              {!oneField && r.subseries && <> · <Link to={'/study/fields?' + context + '&q=' + r.cip + '#fields-table'}>Related occupations</Link></>}</small></th>
            <td data-label="IRCC category">{r.category}</td><td data-label="Study permit application"><Condition text={r.studyPermitEligibility} windows={r.studyPermitWindows} /></td>
            <td data-label="PGWP application"><Condition text={r.pgwpEligibility} windows={r.pgwpWindows} /></td>
          </tr>)}</tbody></table></div> : <EmptyState title="No fields match these filters">Try a different CIP code, title or category.</EmptyState>}
        {!!rows.length && <p className="study-note" id="field-dates">The last two columns show whether your field meets the PGWP field of study requirement based on when you applied for each permit.</p>}
        {pages > 1 && <nav className="study-pagination" aria-label="Field result pages">
          <Button disabled={page === 1} onClick={() => turn(page - 1)}>Previous</Button><span>Page {page} of {pages}</span>
          <Button disabled={page === pages} onClick={() => turn(page + 1)}>Next</Button>
        </nav>}
      </>}
    </section>
    <p className="study-actions"><Link to="/study/schools">Find a designated school</Link></p>
  </div>;
}
