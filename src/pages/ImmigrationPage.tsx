import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCore } from '../data/core';
import { useJSON } from '../data/useJSON';
import type { ProgramRecord } from '../types/contract';
import { jurisdictionName, ProgramCard, STATUS_LABEL, CATEGORY_LABEL } from '../components/immigration/ProgramCard';
import { applyPilotClosure, PROGRAM_GROUPS, programGroupHref, programInGroup, programMatchesPlace } from '../components/immigration/programGroups';
import { Button, ButtonLink } from '../components/ui/Button';
import { Combobox, type ComboOption } from '../components/ui/Combobox';
import { EmptyState } from '../components/ui/EmptyState';
import { Icon } from '../components/ui/Icon';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import { SourceNote } from '../components/ui/SourceNote';
import { usePageTitle } from '../lib/hooks';
import { normalize, PROVINCE_ORDER, provinceName, searchPlaces } from '../lib/places';
import { plural } from '../lib/format';
import { useUrlState } from '../lib/state';
import type { Place } from '../types/contract';
import '../styles/immigration.css';
import '../styles/services.css';

const SUPPORT: ProgramRecord['category'][] = ['pre_arrival', 'settlement_support'];
const JURIS_ORDER = ['federal', ...PROVINCE_ORDER];

function matchesText(p: ProgramRecord, q: string) {
  const hay = normalize([p.name, p.shortName, p.operator, p.purpose, p.audience, p.geography, p.jobOfferNote, p.status?.note, ...(p.links ?? []).map((link) => link.label), ...(p.majorConditions ?? [])].filter(Boolean).join(' '));
  return q.split(' ').every((w) => hay.includes(w));
}

export default function ImmigrationPage() {
  const title = 'Immigration programs';
  usePageTitle(title);
  const location = useLocation();
  const core = useCore();
  const programs = useJSON<ProgramRecord[]>('programs.json');
  const [params, update] = useUrlState();
  const juris = params.get('jurisdiction') ?? '';
  const category = params.get('category') ?? '';
  const status = params.get('status') ?? '';
  const job = params.get('job') ?? '';
  const programId = params.get('program') ?? '';
  const q = params.get('q') ?? '';
  const group = PROGRAM_GROUPS.some((item) => item.id === params.get('group')) ? params.get('group') ?? '' : '';
  const groupNav = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = groupNav.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const viewport = nav.getBoundingClientRect();
    const link = active.getBoundingClientRect();
    // Reveal the current group within this horizontal strip without moving the page.
    if (link.left < viewport.left) nav.scrollLeft += link.left - viewport.left - 8;
    else if (link.right > viewport.right) nav.scrollLeft += link.right - viewport.right + 8;
  }, [group, location.search]);
  const placeId = params.get('place') && core.placeById.has(params.get('place')!) ? params.get('place')! : '';
  const place = placeId ? core.placeById.get(placeId)! : null;

  const all = useMemo(() => programs.data?.map(p => applyPilotClosure(p)) ?? [], [programs.data]);
  const byId = useMemo(() => new Map(all.map((p) => [p.id, p])), [all]);
  const nq = normalize(q);

  const filtered = useMemo(
    () =>
      all.filter((p) => {
        if (!programInGroup(p, group)) return false;
        if (programId && p.id !== programId) return false;
        if (juris && p.jurisdiction !== juris) return false;
        if (category && p.category !== category) return false;
        if (status && (p.status?.value ?? 'unknown') !== status) return false;
        if (job && p.jobOfferRequired !== job) return false;
        if (place && !programMatchesPlace(p, place)) return false;
        return !nq || matchesText(p, nq);
      }),
    [all, juris, category, status, job, place, nq, programId, group],
  );

  const support = filtered.filter((p) => SUPPORT.includes(p.category));
  const main = filtered.filter((p) => !SUPPORT.includes(p.category));
  const jurisdictions = [...JURIS_ORDER, ...new Set(all.map((p) => p.jurisdiction).filter((j) => !JURIS_ORDER.includes(j)))];
  const groups = jurisdictions.map((j) => ({ j, items: main.filter((p) => p.jurisdiction === j) })).filter((g) => g.items.length);
  const filtering = !!(juris || category || status || job || placeId || q || programId || group);

  const jurisOptions = useMemo(() => {
    const present = new Set(all.map((p) => p.jurisdiction as string));
    return [
      { value: '', label: 'All jurisdictions' },
      ...JURIS_ORDER.filter((j) => present.has(j)).map((j) => ({ value: j, label: j === 'federal' ? 'Federal (IRCC)' : j === 'QC' ? 'Québec (its own system)' : provinceName(j) })),
    ];
  }, [all]);
  const catOptions = useMemo(() => {
    const present = new Set(all.map((p) => p.category));
    return [{ value: '', label: 'All categories' }, ...(Object.keys(CATEGORY_LABEL) as (keyof typeof CATEGORY_LABEL)[]).filter((c) => present.has(c)).map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))];
  }, [all]);

  const search = useCallback(
    (qq: string): ComboOption<Place>[] =>
      (qq.trim() ? searchPlaces(core.places, qq, 10).map((m) => m.place) : [...core.places].sort((a, b) => a.name.localeCompare(b.name))).map((p) => ({
        key: p.id,
        label: p.name,
        item: p,
        description: `${p.statLabel} · ${provinceName(p.province)}`,
      })),
    [core.places],
  );

  const placeNames = (p: ProgramRecord) => (p.placeIds ?? []).map((id) => core.placeById.get(id)?.name).filter((n): n is string => !!n);
  const card = (p: ProgramRecord) => <ProgramCard key={p.id} p={p} parentName={p.parentId ? byId.get(p.parentId)?.name : undefined} placeNames={placeNames(p)} />;

  return (
    <div className="page imm">
      <nav ref={groupNav} className="program-groups" aria-label="Program groups">
        <ul>{PROGRAM_GROUPS.map((item) => (
          <li key={item.id}><Link to={programGroupHref(location.search, item.id, location.hash)} aria-current={group === item.id ? 'page' : undefined}>{item.label}</Link></li>
        ))}</ul>
      </nav>
      <SectionHeader
        level={1}
        kicker="Immigration"
        title={title}
        dek="A reference directory of the main federal, provincial and community pathways to live in Canada, with links to the official page for each."
      />

      <section className="imm__calculator" aria-labelledby="imm-calculator-title">
        <div><h2 id="imm-calculator-title" className="h3">Research your options</h2><p>Check requirements, settlement funds and employer lists or calculate your CRS.</p></div>
        <ButtonLink to="/immigration/explorer" variant="primary" iconRight="arrowRight">Immigration Explorer</ButtonLink>
        <ButtonLink to="/immigration/express-entry" iconRight="arrowRight">Open EE calculator</ButtonLink>
      </section>

      <aside className="imm__disclaimer" aria-label="Important">
        <Icon name="info" size={18} />
        <p>
          <strong>Reference information only — not legal or immigration advice, and not an eligibility assessment.</strong> Programs, streams, fees and intake change often. Always confirm the current rules on the official page before you decide or apply.
        </p>
      </aside>

      <section className="imm__filters" aria-label="Filter programs">
        {programId && <p>Linked program: {byId.get(programId)?.name ?? programId}. <Button variant="ghost" size="sm" onClick={() => update({ program: null })}>Show all programs</Button></p>}
        <div className="field imm__search">
          <label htmlFor="imm-q" className="field__label label">
            Search programs
          </label>
          <div className="imm__searchbox">
            <Icon name="search" size={16} />
            <input id="imm-q" type="search" value={q} placeholder="Name, purpose, who it is for, conditions…" onChange={(e) => update({ q: e.target.value || null }, { replace: true })} />
          </div>
        </div>
        <Select label="Jurisdiction" value={juris} onChange={(v) => update({ jurisdiction: v || null })} options={jurisOptions} />
        <Select label="Category" value={category} onChange={(v) => update({ category: v || null })} options={catOptions} />
        <Select
          label="Job offer"
          value={job}
          onChange={(v) => update({ job: v || null })}
          options={[
            { value: '', label: 'Any' },
            { value: 'yes', label: 'Job offer required' },
            { value: 'no', label: 'No job offer required' },
            { value: 'conditional', label: 'Job offer or qualifying alternative' },
            { value: 'varies', label: 'Depends on stream' },
          ]}
        />
        <Select
          label="Recorded status"
          value={status}
          onChange={(v) => update({ status: v || null })}
          options={[
            { value: '', label: 'Any' },
            ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label })),
            { value: 'unknown', label: 'No status recorded' },
          ]}
        />
        <Combobox
          label="Place"
          placeholder="Any place"
          search={search}
          selected={place ? { key: place.id, label: place.name, item: place } : null}
          onSelect={(o) => update({ place: o ? o.key : null })}
          openOnFocus
          hint="Includes regional programs and pilots mapped to this place. Confirm the exact boundaries with the community."
          emptyMessage={(s) => <>No place matches “{s}”.</>}
        />
      </section>

      <div className="imm__count" role="status">
        {programs.loading ? 'Loading programs…' : `${plural(filtered.length, 'program')}${filtering ? ' match your filters' : ''}`}
        {filtering && (
            <Button variant="ghost" size="sm" onClick={() => update({ jurisdiction: null, category: null, status: null, job: null, place: null, q: null, program: null, group: null })}>
            Clear filters
          </Button>
        )}
      </div>

      {filtered.some((p) => p.category === 'atlantic' || p.category === 'community_pilot') && (
        <p className="imm__lede">
          Federal status and local intake can differ. Check the job location against the official boundary and confirm
          the employer’s designation for your program. Listed employers may have no vacancies.
        </p>
      )}
      {place && <p className="imm__lede">
        Some communities are outside the city list. <Link className="link" to="/immigration/programs?group=community">Browse all community pilots</Link>
      </p>}
      {programs.loading && <p className="imm__state">Loading the program reference…</p>}
      {programs.error && (
        <EmptyState title="The program reference is not available yet">
          <p>
            <code>programs.json</code> could not be loaded ({programs.error.message}). It is produced by the immigration pipeline — run <code>npm run data:build</code> and reload.
          </p>
        </EmptyState>
      )}
      {programs.data && all.length === 0 && (
        <EmptyState title="No programs in this snapshot">
          <p>The reference file is empty. Rebuild the data with <code>npm run data:build</code>.</p>
        </EmptyState>
      )}
      {programs.data && all.length > 0 && filtered.length === 0 && (
        <EmptyState title="No programs match" action={<Button onClick={() => update({ jurisdiction: null, category: null, status: null, job: null, place: null, q: null, program: null, group: null })}>Clear filters</Button>}>
          <p>Try fewer filters or a broader word.</p>
        </EmptyState>
      )}

      {support.length > 0 && (
        <section className="imm__group" aria-labelledby="g-support">
          <h2 id="g-support" className="h2">
            Newcomer and pre-arrival support
          </h2>
          <p className="imm__lede">Free services that help before and after you arrive. These are not immigration pathways and do not grant status.</p>
          <div className="imm__cards">{support.map(card)}</div>
        </section>
      )}

      {groups.map(({ j, items }) => (
        <section key={j} className="imm__group" aria-labelledby={`g-${j}`}>
          <h2 id={`g-${j}`} className="h2">
            {jurisdictionName(j as ProgramRecord['jurisdiction'])}
            <span className="imm__n num">{items.length}</span>
          </h2>
          {j === 'QC' && <p className="imm__lede">Québec selects its own economic immigrants under a separate system from the rest of Canada. Check the Québec government’s pages first.</p>}
          <div className="imm__cards">{items.map(card)}</div>
        </section>
      ))}

      {programs.data && all.length > 0 && (
        <SourceNote lead="Sources" sourceId={[...new Set(all.map((p) => p.sourceId))].slice(0, 40)} />
      )}
    </div>
  );
}
