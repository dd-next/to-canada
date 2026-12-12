import { Link } from 'react-router-dom';
import { allocationUrl } from '../data/permitAllocations';
import { useMemo, useRef } from 'react';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import SchoolListing, { ProgramCaveat } from '../components/study/SchoolListing';
import { useExplorer } from '../data/explorer';
import { useJSON } from '../data/useJSON';
import { usePageTitle } from '../lib/hooks';
import { formatNumber } from '../lib/format';
import { PROVINCE_ORDER, provinceName } from '../lib/places';
import { useUrlState } from '../lib/state';
import type { SchoolDirectory } from '../types/study';
import '../styles/study.css';

const PAGE_SIZE = 20;
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const sorted = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b, 'en-CA'));
const options = (all: string, values: string[], selected: string, label = (v: string) => v) =>
  [{ value: '', label: all }, ...values.map(value => ({ value, label: label(value) })),
    ...(selected && !values.includes(selected) ? [{ value: selected, label: `${selected} (unavailable)` }] : [])];

export default function StudySchoolsPage({ immigration = false }: { immigration?: boolean }) {
  usePageTitle(immigration ? 'Study & PGWP — Immigration' : 'Schools — Study');
  const feed = useJSON<SchoolDirectory>('study/schools.json');
  const { places, placeById } = useExplorer();
  const [params, update] = useUrlState();
  const heading = useRef<HTMLHeadingElement>(null);
  const q = params.get('q') ?? '';
  const province = params.get('province') ?? '';
  const place = params.get('place') ?? '';
  const selectedPlace = placeById.get(place);
  const areas = places.filter(p => !province || p.province === province);
  const field = params.get('field');
  const noc = params.get('noc');
  const context = new URLSearchParams();
  if (field && /^\d{2}\.\d{4}$/.test(field)) context.set('field', field);
  if (noc && /^\d{5}$/.test(noc)) context.set('noc', noc);
  if (selectedPlace) context.set('place', selectedPlace.id);
  if (selectedPlace || province) context.set('province', selectedPlace?.province ?? province);
  const sector = params.get('sector') ?? '';
  const kind = params.get('type') ?? '';
  const listed = params.has('pgwp') ? params.get('pgwp') === '1' : immigration;
  const facets = useMemo(() => {
    const schools = feed.data?.schools ?? [];
    return { kinds: sorted(schools.flatMap(s => s.institutionType ? [s.institutionType] : [])),
      sectors: sorted(schools.map(s => s.publicPrivate)) };
  }, [feed.data]);
  const matches = useMemo(() => {
    const query = fold(q);
    return (feed.data?.schools ?? []).flatMap(school => {
      if ((sector && sector !== school.publicPrivate) || (kind && kind !== (school.institutionType ?? 'unknown'))) return [];
      const campuses = school.campuses.filter(c => (!province || c.province === province) && (!place || c.placeId === place));
      const eligible = campuses.filter(c => !listed || c.pgwpListed);
      if (!eligible.length) return [];
      const named = query ? eligible.filter(c => fold(c.institutionName).includes(query)) : [];
      if (query && !fold(school.dliNumber).includes(query) && !named.length &&
          !eligible.some(c => fold(c.city).includes(query) || fold(c.campus).includes(query))) return [];
      const names = new Set(named.map(c => c.institutionName));
      const matchedName = names.size === 1 ? named[0].institutionName : undefined;
      return [{ school, campuses: eligible, matchedName }];
    }).sort((a,b) => a.school.name.localeCompare(b.school.name, 'en-CA') || a.school.dliNumber.localeCompare(b.school.dliNumber));
  }, [feed.data, q, province, place, sector, kind, listed]);
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.max(1, Math.min(pageCount, Number.parseInt(params.get('page') ?? '', 10) || 1));
  const change = (key: string, value: string, replace = false) => update({ [key]: value || null, page: null }, { replace });
  const turnPage = (n: number) => {
    update({ page: n === 1 ? null : n });
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  };
  const clear = () => update({ q: null, province: null, place: null, sector: null, type: null, pgwp: immigration ? 'all' : null, page: null });
  return <div className="page study">
    <SectionHeader level={1} title={immigration ? 'Study & PGWP' : 'Designated learning institutions'}
      dek={immigration ? 'This directory opens with IRCC’s PGWP listing filter selected. Choose a campus and confirm your specific program with IRCC.' :
        'Search post-secondary schools by name, campus, city or DLI number. The PGWP listing can vary between campuses of the same school.'} />
    <p>IRCC sometimes lists several campuses under one city. Open the official directory to confirm a campus address.</p>
    <ProgramCaveat />
    <p className="study-note"><Link to={allocationUrl(province || places.find(p => p.id === place)?.province)}>
      Check study permit allocations and PAL/TAL exemptions
    </Link></p>
    <section className="study-filters" aria-label="Filter schools">
      <label className="field"><span className="field__label label">Search schools</span>
        <input type="search" value={q} onChange={e => change('q', e.target.value, true)} placeholder="School, city or DLI number" /></label>
      <Select label="Province or territory" value={province} onChange={v => update({ province: v || null, place: v && v !== selectedPlace?.province ? null : place || null, page: null })} options={options('All provinces and territories', PROVINCE_ORDER, province, provinceName)} />
      <Select label="Place" value={place} onChange={v => change('place', v)} options={options('All places', sorted(areas.map(p => p.id)), place, id => { const p = placeById.get(id)!; return p.name + ', ' + p.province; })} />
      <Select label="Public or private" value={sector} onChange={v => change('sector', v)} options={options('All sectors', facets.sectors, sector)} />
      <Select label="Institution type" value={kind} onChange={v => change('type', v)} options={options('All institution types', [...facets.kinds, 'unknown'], kind, v => v === 'unknown' ? 'Type unavailable' : v)} />
      <label className="study-checkbox"><input type="checkbox" checked={listed} onChange={e => change('pgwp', e.target.checked ? '1' : immigration ? 'all' : '')} /> Listed as offering PGWP-eligible programs</label>
    </section>
    {selectedPlace && <p className="study-version">Campus area · {selectedPlace.name}, {selectedPlace.statLabel}. Only campus cities matched to this area are included.</p>}
    {context.has('field') && <p className="study-note">You looked up CIP {field}. The DLI list does not link programs to six-digit CIP codes. These results show schools in your chosen area. Confirm the code and availability at the specific campus.</p>}
    <div className="study-actions">
      {selectedPlace && <Link to={'/place/' + selectedPlace.id + '#study'}>Study in {selectedPlace.name}</Link>}
      <Link to={'/study/costs?' + context}>Tuition and graduate earnings</Link>
      <Link to={'/study/fields?' + new URLSearchParams({ ...(context.has('field') ? { q: field! } : {}), ...(selectedPlace ? { place } : {}), ...(context.has('noc') ? { noc: noc! } : {}) })}>Check IRCC fields</Link>
    </div>
    {feed.loading && <p role="status">Loading the IRCC directory…</p>}
    {feed.error && <EmptyState title="School directory could not be loaded">Reload the page to try again.</EmptyState>}
    {feed.data && <>
      <div className="study-results">
        <h2 className="h3" tabIndex={-1} ref={heading} aria-live="polite">{formatNumber(matches.length)} {matches.length === 1 ? 'school' : 'schools'}</h2>
        {(q || province || place || sector || kind || listed) && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
      </div>
      {matches.length === 0 && <EmptyState title="No schools match these filters">Try another place, school name or listing status.</EmptyState>}
      <div className="study-list">{matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(({ school, campuses, matchedName }) =>
        <SchoolListing key={school.dliNumber} school={school} campuses={campuses} matchedName={matchedName} />)}</div>
      {pageCount > 1 && <nav className="study-pagination" aria-label="School result pages">
        <Button disabled={page === 1} onClick={() => turnPage(page - 1)}>Previous</Button>
        <span>Page {page} of {pageCount}</span>
        <Button disabled={page === pageCount} onClick={() => turnPage(page + 1)}>Next</Button>
      </nav>}
    </>}
  </div>;
}
