import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useExplorer } from '../data/explorer';
import type { StudentBudgetData } from '../types/study-costs';
import { studentRates } from '../components/budget/studentRates';
import { useJSON } from '../data/useJSON';
import type { Occupation, Place, WageTable } from '../types/contract';
import { CompareTable } from '../components/compare/CompareTable';
import { RentBasisControl } from '../components/budget/RentBasisControl';
import { DotStrips } from '../components/compare/DotStrips';
import { buildMeasures, type Measure } from '../components/compare/measures';
import { ProfessionPicker } from '../components/explore/ProfessionPicker';
import { buildModel, decodeScenario, encodeScenario, publicBudgetParams, hasSharedNumbers, stripSharedNumbers, UNIT_TYPES, useScenario, type Scenario, type UnitType } from '../components/budget/scenario';
import { ButtonLink } from '../components/ui/Button';
import { Combobox, type ComboOption } from '../components/ui/Combobox';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { ToggleChip } from '../components/ui/Chip';
import { SourceNote } from '../components/ui/SourceNote';
import { usePageTitle } from '../lib/hooks';
import { compareColor } from '../lib/colors';
import { formatCAD } from '../lib/format';
import { ROOM_NOTE, unitTypeButton, unitTypeSlug } from '../lib/layers';
import { describeMatch, provinceName, searchPlaces } from '../lib/places';
import { useCompareSelection, useFavourites, useUrlState } from '../lib/state';
import '../styles/compare.css';

const SUGGESTIONS: { label: string; ids: string[] }[] = [
  { label: 'Toronto · Calgary · Halifax', ids: ['toronto', 'calgary', 'halifax'] },
  { label: 'Vancouver · Edmonton · Winnipeg', ids: ['vancouver', 'edmonton', 'winnipeg'] },
  { label: 'Montréal · Ottawa · Québec City', ids: ['montreal', 'ottawa', 'quebec-city'] },
  { label: 'Kitchener-Waterloo · London · Windsor', ids: ['kitchener-waterloo', 'london', 'windsor'] },
];
const STRIP_PREFERENCE = ['municipal_population', 'household_income_after_tax', 'shelter_cost_burden', 'noc_wage', 'rent_share', 'rent_vacancy_rate', 'lfs_unemployment_rate', 'cost_mbm_total', 'cpi_rent_change_1y', 'imm_retention_5y'];

function pickStripMeasures(measures: Measure[], unit: string, family: string): Measure[] {
  const out: Measure[] = [];
  const add = (m?: Measure) => m && !out.includes(m) && out.length < 8 && out.push(m);
  add(measures.find(m => m.id === `${family}_${unitTypeSlug(unit)}`));
  for (const p of STRIP_PREFERENCE) add(measures.find(m => m.id === p));
  // new domains (climate, people, immigration) fill remaining slots
  for (const c of ['climate', 'people'] as const) for (const m of measures.filter((x) => x.category === c)) add(m);
  return out;
}

function sharingPatch(params: URLSearchParams, encoded: URLSearchParams | null) {
  const patch: Record<string, string | null> = {};
  const publicParams = new URLSearchParams(params);
  stripSharedNumbers(publicParams);
  for (const key of params.keys()) {
    if (!encoded?.has(key) && (!publicParams.has(key) || (encoded && key === 'place'))) patch[key] = null;
  }
  if (encoded) for (const [key, value] of encoded) {
    if (params.get(key) !== value) patch[key] = value;
  }
  return patch;
}

export default function ComparePage() {
  usePageTitle('Compare places');
  const core = useExplorer();
  const [params, updateUrl] = useUrlState();
  const validIds = useMemo(() => new Set(core.places.map((p) => p.id)), [core.places]);
  const tray = useCompareSelection('compare', validIds);
  const favourites = useFavourites();
  const [stored, setScenario] = useScenario();

  const selected = useMemo(() => tray.ids.map((id) => core.placeById.get(id)!).filter(Boolean), [tray.ids, core.placeById]);

  // Complete shared links are independent of the recipient's local budget.
  const urlScenario = hasSharedNumbers(params);
  const scenario: Scenario = useMemo(() => decodeScenario(params, stored), [params, stored]);
  const unit: UnitType = scenario.unit;
  const noc = scenario.noc;
  const occupations = useJSON<Occupation[]>('occupations.json');
  const occupation = noc ? (occupations.data?.find((o) => o.noc === noc) ?? null) : null;
  const wages = useJSON<WageTable>(noc ? 'wages.json' : null);

  const family = !scenario.buying && scenario.rentBasis === 'cmhc' ? 'rent_cmhc_avg' : 'rent_asking';
  const measures = useMemo(() => buildMeasures(core, unit, noc ? (occupation ?? { noc, title: `NOC ${noc}` }) : null, wages.data, family), [core, unit, noc, occupation, wages.data, family]);
  const strips = useMemo(() => pickStripMeasures(measures, unit, family), [measures, unit, family]);
  const studentData = useJSON<StudentBudgetData>(scenario.student ? 'study/student-budget.json' : null);
  const models = useMemo(() => selected.map(p => buildModel(core, p, scenario, {
    studyRates: studentRates(studentData.data, p.province, scenario.study.level),
  })), [core, selected, scenario, studentData.data]);

  // ---- add places
  const search = useCallback(
    (q: string): ComboOption<Place>[] => {
      const pool = core.places.filter((p) => !tray.ids.includes(p.id));
      const opts = (list: Place[]) => list.map((p) => ({ key: p.id, label: p.name, item: p, description: `${p.statLabel} · ${provinceName(p.province)}` }));
      if (!q.trim()) return opts([...pool].sort((a, b) => a.name.localeCompare(b.name)));
      return searchPlaces(pool, q, 10).map((m) => ({ key: m.place.id, label: m.place.name, item: m.place, description: describeMatch(m) }));
    },
    [core.places, tray.ids],
  );
  const favs = favourites.ids.filter((id) => validIds.has(id) && !tray.ids.includes(id));

  const shareScenario = urlScenario;
  // Sharing can change the URL's place to the column with a rent override.
  // Only the public controls are editable here. Keep the original private inputs.
  const [localShare, setLocalShare] = useState<{ place: string | null } | null>(null);
  const localScenario = localShare && shareScenario ? {
    ...stored, unit, rentBasis: scenario.rentBasis, noc, student: scenario.student,
  } : scenario;
  const toggleShare = (on: boolean) => {
    const patch = sharingPatch(params, on ? encodeScenario(scenario, { placeIds: tray.ids }) : null);
    if (!on && shareScenario) {
      if (localShare) patch.place = localShare.place;
      setScenario(() => localScenario);
    }
    setLocalShare(on ? { place: params.get('place') } : null);
    updateUrl(patch);
  };
  useEffect(() => {
    if (!shareScenario || !core.places.length) return;
    // Changing a shared comparison also removes private overrides for the places it no longer displays.
    const patch = sharingPatch(params, encodeScenario(scenario, { placeIds: tray.ids }));
    if (Object.keys(patch).length) updateUrl(patch, { replace: true });
  }, [core.places.length, params, scenario, shareScenario, tray.ids, updateUrl]);
  const budgetScenario = { ...localScenario, placeId: selected[0]?.id ?? scenario.placeId };
  const budgetHref = `/budget?${publicBudgetParams(budgetScenario)}`;

  const suggestions = SUGGESTIONS.filter((s) => s.ids.every((id) => validIds.has(id)));
  const ready = selected.length > 0;

  return (
    <div className="page compare">
      <header className="page-header">
        <SectionHeader
          level={1}
          kicker="Compare"
          title="Side by side"
          dek="Line up to three places on rent, work, cost of living and more. Every value keeps its period and the geography it was measured for."
        />
        <Link className="link" to={`/find-my-city?unit=${unitTypeSlug(unit)}&rentBasis=${scenario.rentBasis}`}>Need a shortlist? Find My City →</Link>
      </header>

      <section className="cmp-controls" aria-label="Places and shared settings">
        <div className="cmp-controls__places">
          <p className="label">Places ({selected.length} of {tray.max})</p>
          <ul className="cmp-chips">
            {selected.map((p, i) => (
              <li key={p.id}>
                <ToggleChip pressed swatch={compareColor(i)} onPressedChange={() => tray.remove(p.id)} aria-label={`Remove ${p.name} from the comparison`} title="Remove">
                  {p.name} ×
                </ToggleChip>
              </li>
            ))}
          </ul>
          <Combobox
            label="Add a place"
            hideLabel
            placeholder={tray.isFull ? 'Remove a place to add another' : 'Add a place — search a city or town'}
            search={search}
            clearOnSelect
            openOnFocus
            disabled={tray.isFull}
            onSelect={(o) => o && tray.add(o.key)}
            emptyMessage={(q) => <>No available place matches “{q}”.</>}
          />
          {favs.length > 0 && !tray.isFull && (
            <p className="cmp-fav">
              <span className="label">Saved:</span>{' '}
              {favs.slice(0, 6).map((id) => (
                <button key={id} type="button" className="linkbtn" onClick={() => tray.add(id)}>
                  + {core.placeById.get(id)!.name}
                </button>
              ))}
            </p>
          )}
        </div>
        <div className="cmp-controls__lens">
          <ProfessionPicker
            occupations={occupations.data}
            loading={occupations.loading}
            error={occupations.error}
            noc={noc}
            onChange={(n) => updateUrl({ noc: n })}
            summary="Adds the median wage and rent as a share of gross pay."
          />
          <div className="field">
            <span className="field__label label">Housing type</span>
            <SegmentedControl
              label="Housing type by bedrooms"
              options={UNIT_TYPES.map((u) => ({ value: u, label: unitTypeButton(u), title: u }))}
              value={unit}
              onChange={(v) => {
                if (!shareScenario) setScenario(s => ({ ...s, unit: v, rentBasis: scenario.rentBasis }));
                updateUrl({ unit: unitTypeSlug(v), ...(shareScenario && v !== unit ? { rent: null } : {}) });
              }}
              block
            />
            {unit === 'Room' && <p className="field__hint">{ROOM_NOTE} Each rent estimate covers one room.</p>}
          </div>
          {!scenario.buying && <RentBasisControl basis={scenario.rentBasis} unit={unit} onChange={rentBasis => {
            if (!shareScenario) setScenario(s => ({ ...s, unit, rentBasis }));
            updateUrl({ rentBasis, ...(shareScenario && rentBasis !== scenario.rentBasis ? { rent: null } : {}) });
          }} />}
        </div>
      </section>

      <section className="cmp-scenario" aria-label="Budget scenario used in this comparison">
        <p>
          <strong>Budget scenario</strong> · {scenario.household} {scenario.household === 1 ? 'person' : 'people'} · {scenario.earners.length ?
            <>{scenario.earners.length === 1 ? 'one salary' : scenario.earners.length + ' salaries'} with {scenario.taxYear} payroll deductions by destination · first pay in {scenario.earners.length === 1 ? 'month' : 'months'} {scenario.earners.map(e => e.startMonth).join(' and ')}</> :
            <>take-home {scenario.income === null ? 'not entered' : `${formatCAD(scenario.income, 2)}/mo from month ${scenario.incomeStartMonth}`}</>} · savings{' '}
          {scenario.savings === null ? 'not entered' : formatCAD(scenario.savings)}.{' '}
          {urlScenario ? 'These amounts are in the page link.' : 'Using the budget saved in this browser.'}{' '}
          {scenario.buying && <span>Buying a home with the same costs in each city. </span>}
          {scenario.student && <span>Coming to study. </span>}
          <Link to={budgetHref} onClick={() => setScenario(() => budgetScenario)} className="link">
            Edit on Budget
          </Link>
          {ready && <> · <Link className="link" to="/plan" onClick={() => setScenario(() => budgetScenario)}>Plan a move to {selected[0].name} →</Link></>}
        </p>
        {scenario.student && studentData.loading && <p role="status">Loading student costs…</p>}
        {scenario.student && studentData.error && <p role="alert">Student costs could not be loaded. Reload to calculate the full scenario.</p>}
        <label className="cmp-share">
          <input type="checkbox" checked={shareScenario} onChange={(e) => toggleShare(e.target.checked)} />
          <span>
            Include the complete budget scenario in this page’s link. <em>Anyone with it can see salaries, pay start months, savings and expenses.</em>
          </span>
        </label>
      </section>

      {!ready ? (
        <EmptyState title="Choose places to compare" className="cmp-empty">
          <p>Search above, add places from the map, or start from a suggestion.</p>
          <ul className="cmp-suggest">
            {suggestions.map((s) => (
              <li key={s.label}>
                <button type="button" className="btn btn--outline btn--md" onClick={() => tray.set(s.ids)}>
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
          <ButtonLink to="/" variant="ghost" iconRight="arrowRight">
            Pick places on the map
          </ButtonLink>
        </EmptyState>
      ) : (
        <>
          {selected.length === 1 && <p className="cmp-hint">Add at least one more place to compare. Showing {selected[0].name} on its own.</p>}
          {noc && !occupation && occupations.data && <p className="cmp-hint">No occupation with NOC code {noc} in this snapshot.</p>}
          {noc && wages.loading && <p className="cmp-hint">Loading wages…</p>}

          <section className="cmp-section" aria-labelledby="strips-h">
            <h2 id="strips-h" className="h2">
              Where they sit among all {core.places.length} places
            </h2>
            <p className="cmp-lede">
              Faint dots show places with comparable data on one fixed scale. Your places are the large coloured, labelled markers. Only matching local geographies, periods, units and methods are placed on the scale.
            </p>
            <DotStrips measures={strips} selected={selected} />
          </section>

          <section className="cmp-section" aria-labelledby="table-h">
            <h2 id="table-h" className="h2">
              Full comparison
            </h2>
            <p className="cmp-lede">
              Best and worst are marked only when every place has a comparable value — same period, same type of geography. Regional and province-wide values are labelled, and never ranked against local ones.
              Budget rows combine your household inputs with available regional benchmarks.
              {' '}<a href="#compare-safety" className="link">Jump to community safety</a>
            </p>
            <CompareTable
              places={selected}
              measures={measures}
              scenario={{ models, hasSavings: scenario.savings !== null, household: scenario.household, unit }}
              onRemove={(id) => tray.remove(id)}
            />
            <SourceNote sourceId={[...new Set(measures.flatMap((m) => m.sourceIds))]} lead="Sources" />
          </section>
        </>
      )}
    </div>
  );
}
