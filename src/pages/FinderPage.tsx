import { useState } from 'react';
import { usePageTitle } from '../lib/hooks';
import { useUrlState } from '../lib/state';
import { Link } from 'react-router-dom';
import { useExplorer } from '../data/explorer';
import { regionalCare } from '../data/regionalCare';
import { finderSafety } from '../data/safety';
import { PROVINCE_ORDER, provinceName } from '../lib/places';
import { FinderContext } from '../components/explore/FinderContext';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { allAreas, compareMunicipalities, evidence, orders, type Order } from '../model/shortlist';
import type { RegulationTable } from '../types/regulation';
import { useJSON } from '../data/useJSON';
import { englishGeoName, formatCAD, formatPeriod } from '../lib/format';
import { unitTypeSlug } from '../lib/layers';
import type { OutlookTable } from '../types/outlooks';
import type { Occupation } from '../types/contract';
import type { StudentBudgetData } from '../types/study-costs';
import { NumberField } from '../components/budget/NumberField';
import { MAX_HOUSEHOLD, publicBudgetParams, mbmCaveat, mbmRegionName, rentArea, rentLabel, rentalSelection, sanitizeScenario, UNIT_TYPES, useScenario, type UnitType } from '../components/budget/scenario';
import { RentBasisControl } from '../components/budget/RentBasisControl';
import { ProfessionPicker } from '../components/explore/ProfessionPicker';
import { SectionHeader } from '../components/ui/SectionHeader';
import { defaults, factors, findCities, totalWeight } from '../model/finder';
import '../styles/budget.css';
import '../styles/finder.css';

const orderNames: Record<Order, string> = {
  renter_cost_burden: 'Rent burden', owner_cost_burden: 'Owner cost burden',
  shelter_cost_burden: 'Housing cost burden', core_housing_need: 'Core housing need',
  municipal_transit_share: 'Transit use',
};
const thresholds = [60, 70, 75, 80, 85, 90, 95];
const labels = { budget: 'Affordability', outlook: 'Job outlook', transit: 'Transit use', winter: 'Milder winters' };
type City = ReturnType<typeof findCities>[number];

function Result({ city, rank, budgetLink, children }: { city: City; rank: number; budgetLink: string; children: React.ReactNode }) {
  const { place, model, roles, edition, transit, winter, parts } = city;
  const [, update] = useScenario();
  const { monthlyBalance, monthlySpending } = model.result;
  const buying = 'buying' in model && model.buying === true;
  const caveat = mbmCaveat(model.mbm, place);
  const basket = model.mbm.find(m => m.obs)?.obs;
  const evidence = {
    budget: formatCAD(monthlySpending, 2) + '/mo · ' + (basket ? mbmRegionName(model.mbm) + ' basket' : 'Your costs'),
    outlook: roles.map(({ noc, outlook }) => 'NOC ' + noc + ' · ' + (outlook ? outlook.label + ' · ' + englishGeoName(outlook.geo.name) + ' region' : 'No regional outlook')).join(' / '),
    transit: transit ? transit.value?.toFixed(1) + '% commute by transit · ' + englishGeoName(transit.geo.name) + (transit.geo.level === 'cma' ? ' CMA' : ' municipality (fallback)') : 'No transit data',
    winter: winter ? winter.value + ' °C in January · ' + winter.geo.name + ' station' : 'No station data',
  };
  const weakest = parts.reduce((a, b) => a.max - a.points >= b.max - b.points ? a : b);
  return (
    <article className="finder-result">
      <div className="finder-line">
        <h3 className="h3"><span className="mono">{rank} / </span><Link to={`/place/${place.id}`}>{place.name}, {place.province}</Link></h3>
        <strong>{city.score.toFixed(1)} / 100</strong>
      </div>
      <p className="finder-meta">{place.statLabel} · {Math.round(city.coverage)}% weighted coverage</p>
      <p>
        {monthlyBalance === null ? <>Estimated monthly costs <b>{formatCAD(monthlySpending, 2)}</b></>
          : <b className={monthlyBalance < 0 ? 'finder-warn' : ''}>{formatCAD(Math.abs(monthlyBalance), 2)} {monthlyBalance < 0 ? 'short each month' : 'left each month'}</b>}
        {buying ? ' · Your ownership costs' : <>
          {' · '}{formatCAD(model.rent.value)} {model.rent.overridden ? 'your rent' : rentLabel[model.rent.basis]}
          {!model.rent.overridden && model.rent.sourced && <> · {rentArea(model.rent.sourced)} · {formatPeriod(model.rent.sourced.period)}</>}
          {!model.rent.overridden && model.rent.sourced?.flags?.includes('use_with_caution') && <span className="finder-warn"> · Use rent estimate with caution</span>}
        </>}
      </p>
      {model.inputs.takeHomeMonthly !== null && <p className="finder-meta">
        At full pay · {formatCAD(model.inputs.takeHomeMonthly, 2)} take-home per month
        {model.year && <> · {formatCAD(model.year.requiredSavings, 2)} needed at arrival
          {model.year.finalSavings !== null && <> · {formatCAD(model.year.finalSavings, 2)} after 12 months</>}
          {model.year.lowestSavings !== null && model.year.lowestSavings < 0 &&
            <strong className="finder-warn"> · Funding gap of {formatCAD(-model.year.lowestSavings, 2)} during year one</strong>}
        </>}
      </p>}
      <div className="finder-parts">
        {parts.map(({ id, points, max }) => (
          <div key={id}>
            <div className="finder-line"><b>{labels[id]}</b><span>{points.toFixed(1)} / {max.toFixed(1)}</span></div>
            <div className="finder-track"><div style={{ width: 100 * points / max + '%' }} /></div>
            {evidence[id]}
          </div>
        ))}
      </div>
      {weakest.max > weakest.points && <p>Biggest trade-off · {labels[weakest.id]} {weakest.available
        ? `falls ${(weakest.max - weakest.points).toFixed(1)} points below your maximum.`
        : 'has no comparable data.'}</p>}
      {children}
      <details>
        <summary>Sources and assumptions</summary>
        {buying ? <p>Ownership amounts are shared across places.</p> : <p>{model.rent.overridden ? 'Your rent override' :
          <>{model.rent.basis === 'cmhc' ? 'CMHC Rental Market Survey · Includes existing tenants' : 'Statistics Canada asking rent'} · {formatPeriod(model.rent.sourced?.period)}</>} · {model.rent.unit}</p>}
        {basket ? <p>Market Basket Measure · {mbmRegionName(model.mbm)} · {basket.period}. {caveat}</p>
          : <p>All required everyday costs were entered manually.</p>}
        {model.inputs.recurring.filter(line => line.origin === 'user' && line.id !== 'rent').map(line =>
          <p key={line.id}>Your monthly amount · {line.label} · {formatCAD(line.amount, 2)}</p>)}
        {model.study && <p>First-year tuition · {formatCAD(model.study.tuition.amount)} · {model.study.tuition.origin === 'user' ? 'Your amount' : model.study.tuition.period}</p>}
        {parts.some(p => p.id === 'outlook') && <p>Job Bank · {edition} · {evidence.outlook}. Provincial substitutes excluded.</p>}
        {transit && <p>Census commuting · {transit.geo.name} · {transit.period}</p>}
        {winter && <p>Climate normals · {winter.geo.name} station · {winter.period}
          {'url' in winter && <> · <a className="link" href={winter.url}>Station record</a></>}</p>}
        <Link className="link" to="/sources">Source directory</Link>
      </details>
      <div className="finder-line">
        <Link className="link" to={budgetLink}>Review {place.name} budget →</Link>
        <Link className="link" to="/plan" onClick={() => update(s => ({ ...s, placeId: place.id, unit: model.rent.unit, rentBasis: model.rent.basis }))}>
          Plan a move to {place.name} →
        </Link>
      </div>
    </article>
  );
}

export default function FinderPage() {
  const title = 'Find My City';
  usePageTitle(title);
  const core = useExplorer();
  // Keep the public comparison view with this history entry. Private amounts stay in the scenario store.
  const [params, setParams] = useUrlState();
  const [limit, setLimit] = useState(10);
  const mode = params.get('basis') === 'census' ? 'census' : 'budget';
  const budget = mode === 'budget';
  const by = params.get('by') as Order | null;
  const order = by && Object.hasOwn(orders, by) ? by : 'renter_cost_burden';
  const provider = Number(params.get('care'));
  // React Router can defer navigation. Commit controlled inputs immediately on click.
  const [filters, showFilters] = useState<typeof allAreas>(() => ({
    province: PROVINCE_ORDER.find(code => code === params.get('region')) ?? '',
    provider: thresholds.includes(provider) ? provider : 0,
    csi: params.get('csi') === '1', school: params.get('pgwp') === '1',
  }));
  function setMode(value: 'budget' | 'census') {
    setParams({ basis: value === 'census' ? value : null }, { replace: true });
    setLimit(10);
  }
  function setFilters(next: typeof allAreas) {
    showFilters(next);
    setParams({ region: next.province, care: next.provider || null, csi: next.csi ? 1 : null,
      pgwp: next.school ? 1 : null }, { replace: true });
    setLimit(10);
  }
  const [stored, update] = useScenario();
  const s = { ...stored, ...rentalSelection(params, stored) };
  const budgetLink = (placeId: string | null) => '/budget?' + publicBudgetParams({ ...s, placeId });
  function changeRental(unit: UnitType, rentBasis: typeof s.rentBasis) {
    update(prev => ({ ...prev, unit, rentBasis }));
    setParams({ unit: unitTypeSlug(unit), rentBasis }, { replace: true });
    setLimit(10);
  }
  const [weights, setWeights] = useState(defaults);
  const occupations = useJSON<Occupation[]>('occupations.json');
  const regulation = useJSON<RegulationTable>(s.noc ? 'regulation.json' : null);
  const hasOccupation = !!(s.noc || s.secondNoc);
  const outlooks = useJSON<OutlookTable>(budget && hasOccupation ? 'outlooks.json' : null);
  const buying = 'buying' in s && s.buying === true;
  const study = useJSON<StudentBudgetData>(budget && s.student ? 'study/student-budget.json' : null);
  const total = totalWeight({ ...weights, outlook: hasOccupation ? weights.outlook : 0 });
  const cities = budget ? findCities(core, s, weights, outlooks.data, study.data) : compareMunicipalities(core, order);
  const screened = cities.map(city => {
    const place = city.place;
    const area = evidence(core, place, { care: regionalCare(place), safety: finderSafety(place) }, filters);
    return { city, area, reason: [area.reason, city.reason].filter(Boolean).join(' · ') };
  });
  const ranked = screened.filter(c => !c.reason);
  const excluded = screened.filter(c => c.reason);
  const compare = publicBudgetParams({ ...s, placeId: null });
  compare.set('compare', ranked.slice(0, 3).map(c => c.city.place.id).join(','));
  const pending = (filters.school && core.municipalStudy.loading) || (budget && (
    (hasOccupation && weights.outlook && !outlooks.data && !outlooks.error) || (s.student && !study.data && !study.error)));
  return (
    <div className="page finder">
      <SectionHeader level={1} kicker="Relocation planner" title={title}
          dek="Which places fit your household? Adjust the priorities to see what you gain and where you compromise." />
      <div className="finder-grid">
        <section className="finder-form" aria-label="Your scenario">
          <SegmentedControl label="Comparison method" size="sm" block value={mode}
            options={[{ value: 'budget', label: 'My budget' }, { value: 'census', label: 'Census' }]}
            onChange={setMode} />
          {budget ? <p>Compare estimated costs using your household settings. Changes also apply in Budget and Compare on this browser.</p>
            : <label className="field">Compare municipalities by
              <select value={order} onChange={e => setParams({ by: e.target.value }, { replace: true })}>
                {Object.entries(orderNames).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
              </select>
            </label>}
          <label className="field">Province or territory
            <select value={filters.province} onChange={e => setFilters({ ...filters, province: e.target.value })}>
              <option value="">Anywhere in Canada</option>
              {PROVINCE_ORDER.map(code => <option key={code} value={code}>{provinceName(code)}</option>)}
            </select>
          </label>
          <ProfessionPicker compact occupations={occupations.data} loading={occupations.loading} error={occupations.error}
            noc={s.noc} onChange={noc => update(prev => ({ ...prev, noc }))} />
          {budget && <>
            {s.household - (s.childCount ?? 0) >= 2 && <ProfessionPicker compact label="Second profession (optional)" occupations={occupations.data}
              loading={occupations.loading} error={occupations.error} noc={s.secondNoc}
              onChange={secondNoc => update(prev => ({ ...prev, secondNoc }))} />}
            <Link className="link" to="/jobs/careers">Compare pay and job offers →</Link>
          </>}
          <h2 className="h3">Area filters</h2>
          <label className="field">Adults with a primary care provider
            <select value={filters.provider} onChange={e => setFilters({ ...filters, provider: Number(e.target.value) })}>
              <option value={0}>Any health region</option>
              {thresholds.map(n => <option key={n} value={n}>At least {n}%</option>)}
            </select>
          </label>
          <label className="finder-check"><input type="checkbox" checked={filters.csi}
            onChange={e => setFilters({ ...filters, csi: e.target.checked })} />Policing CMA Crime Severity Index at or below Canada’s</label>
          <label className="finder-check"><input type="checkbox" checked={filters.school}
            onChange={e => setFilters({ ...filters, school: e.target.checked })} />Campus with a PGWP listing in the profile area</label>
          <p>Filters require published evidence. A campus listing cannot confirm eligibility for your program.</p>
          <button type="button" className="link" onClick={() => setFilters(allAreas)}>Clear area filters</button>
          {budget && <>
            <h2 className="h3">Your household</h2>
            <div className="finder-parts">
              <label className="field">People
                <select value={s.household} onChange={e => update(prev => sanitizeScenario({ ...prev, household: Number(e.target.value) }))}>
                  {Array.from({ length: MAX_HOUSEHOLD }, (_, i) => <option key={i}
                    disabled={i + 1 < (s.childCount ?? 0) + Math.max(1, s.earners.length)}>{i + 1}</option>)}
                </select>
              </label>
              {buying ? <p>Buying a home · Edit ownership costs in Budget.</p> : <label className="field">Rental type
                <select value={s.unit} onChange={e => changeRental(e.target.value as UnitType, s.rentBasis)}>
                  {UNIT_TYPES.map(u => <option key={u}>{u}</option>)}
                </select>
              </label>}
            </div>
            {!buying && <RentBasisControl basis={s.rentBasis} unit={s.unit} onChange={basis => changeRental(s.unit, basis)} />}
            {!buying && s.rentBasis === 'asking' && s.unit === 'Room' && <p>Rent covers one room in a shared dwelling. Check that it fits your household.</p>}
            {s.earners.length ? <p>Using {s.earners.length === 1 ? 'one salary' : s.earners.length + ' salaries'} with {s.taxYear} payroll deductions for each destination.
              {' '}<Link className="link" to={budgetLink(s.placeId)}>Edit pay and start months</Link></p> :
              <NumberField label="Monthly household take-home pay" value={s.income} placeholder="Optional"
                onChange={income => update(prev => ({ ...prev, income }))} />}
            <NumberField label="Monthly childcare" value={s.user.childcare ?? null} placeholder="Optional"
              onChange={value => update(prev => {
                const user = { ...prev.user };
                if (value === null) delete user.childcare;
                else user.childcare = value;
                return { ...prev, user };
              })} />
            <Link className="link" to="/family">Estimate child care and benefits →</Link>
            <p>Includes saved expenses and overrides{s.student && ', including study costs'}. Blank optional costs are excluded.
              {' '}<Link className="link" to={budgetLink(s.placeId)}>Edit full budget</Link></p>
            <h2 className="h3">Your priorities</h2>
            <p>Choose 0 to ignore a factor or 5 for highest priority.</p>
            {factors.map(id => {
              const disabled = id === 'outlook' && !hasOccupation;
              const value = disabled ? 0 : weights[id];
              return <label key={id}>
                <span className="finder-line">{labels[id]} <span>{disabled ? 'Choose a profession' : `${value} / 5 · ${total ? Math.round(100 * value / total) : 0}%`}</span></span>
                <input aria-label={labels[id]} type="range" min="0" max="5" disabled={disabled} value={value}
                  onChange={e => setWeights({ ...weights, [id]: Number(e.target.value) })} />
              </label>;
            })}
            <button className="link" onClick={() => setWeights(defaults)}>Reset priorities</button>
          </>}
          <a className="link" href="#matches">Jump to results{!pending && (!budget || total > 0) ? ` · ${ranked.length} ranked` : ''} ↓</a>
        </section>
        <section id="matches">
          <h2 className="h2">Your shortlist</h2>
          <p>Screening {core.places.length} places. {budget ? <>A complete budget requires housing and living costs. <button className="link" onClick={() => setMode('census')}>Compare municipalities without a budget →</button></>
            : <>2021 Census · {orders[order]} · {order === 'municipal_transit_share' ? 'Highest first' : 'Lowest first'}.{' '}
              <Link className="link" to={'/?metric=' + order}>View map →</Link></>}</p>
          {budget && !buying && s.rentBasis === 'cmhc' && s.unit !== 'Room' && <p className="finder-meta">CMHC survey · {s.unit}. These averages include existing leases. Check local listings for move-in prices.</p>}
          {!budget && <p>{core.metricById.get(order)?.description} These historical figures do not describe current asking rents or your own budget. Ties are alphabetical.</p>}
          <details className="finder-method">
            <summary>What the area filters measure</summary>
            <p>CIHI’s 2025 estimate covers adults with a family doctor, nurse practitioner or primary care team in the named health region. It cannot predict access for a new patient.</p>
            <p>The Crime Severity Index weights police-reported offences by severity. A metropolitan policing area can span municipalities. Reporting, tourism and population size affect the index. It cannot determine personal safety.</p>
            <p>IRCC lists campuses within the profile area shown, which may include neighbouring municipalities. Confirm your specific program. Licensing rules depend on jurisdiction and role. These filters and links add no points.</p>
          </details>
          {budget && <details className="finder-method">
            <summary>How points and coverage work</summary>
            <p>Each priority gets its share of 100 points. Scores rise linearly between the following fixed limits and stop at either end. These limits are planning assumptions. For a fixed scenario, missing observations earn zero and keep their weight. Coverage adds up the weights with data. Ties favour better coverage, then alphabetical order.</p>
            <p>Affordability · From a $1,500 monthly deficit to a $1,500 surplus. Without income, lower costs score higher from $6,000 down to $1,000. Costs include housing and a regional basket scaled to household size, excluding shelter. Missing required costs or a known arrival shortfall prevent ranking. Leaving savings empty disables the arrival cash check. Check savings and deposits in Budget.</p>
            <p>Job outlook · Choosing a profession activates this weight. The primary economic region earns all its points for a Job Bank outlook of Moderate or better and none otherwise. Places can share a region. Provincial substitutes are excluded. Ratings describe regional prospects and cannot predict a job offer.</p>
            <p>Transit · 0 to 25% of commuters using public transit in the 2021 Census. We use the full census metropolitan area (CMA) where available and otherwise the principal municipality. Usage does not measure service quality. Winter · −25 to +5 °C at the reference station in January. Stations may be shared or outside city boundaries.</p>
          </details>}
          {core.municipalStudy.error && filters.school && <p role="alert">Municipal school data could not load. Places without a confirmed listing are excluded.</p>}
          {s.noc && regulation.error && <p role="alert">Licensing records are unavailable. Confirm requirements with the regulator.</p>}
          {budget && hasOccupation && weights.outlook > 0 && outlooks.data && <p>Job Bank · {outlooks.data.edition} · Each selected profession has an equal share of job points. A regional outlook of Moderate or better earns that share. Lower or missing ratings earn zero.</p>}
          {outlooks.error && hasOccupation && <p role="alert">Job outlooks unavailable. This factor earns zero points everywhere.</p>}
          {study.error && s.student && <p role="alert">Study data unavailable. Check your costs in Budget.</p>}
          {budget && !total ? <p role="status">Give at least one priority a weight above zero.</p> : pending ? <p role="status">Loading benchmarks…</p> : <>
            <div className="finder-line">
              <strong role="status">{ranked.length} ranked · {excluded.length} unranked</strong>
              {ranked.length >= 2 && <Link className="link" to={'/compare?' + compare}>Compare top {Math.min(3, ranked.length)} →</Link>}
            </div>
            {budget && s.savings === null && <p className="finder-meta">Savings unknown. Arrival cash has not been checked.</p>}
            {budget && s.income === null && !s.earners.length && <p className="finder-meta">Enter take-home pay to rank by monthly balance instead of cost.</p>}
            {budget && s.earners.some(e => e.gross === null) && <p className="finder-warn">Incomplete pay. Ranking uses spending until you enter the missing salary in Budget.</p>}
            {budget && (s.earners.length > 0 || s.income !== null) && <p className="finder-meta">Affordability uses a full month of pay at initial rates. The first-year figures include job start dates and any changes from month seven.</p>}
            {!ranked.length && <p>No matches. Clear a filter or switch comparison methods to see more places.</p>}
            {excluded.length > 0 && <details key={ranked.length ? 'some' : 'none'}>
              <summary>Why {excluded.length} places are unranked</summary>
              {excluded.map(({ city: { place }, reason }) => <p key={place.id}>
                <Link className="link" to={budget ? budgetLink(place.id) : '/place/' + place.id}>{place.name}</Link> · {reason}
              </p>)}
            </details>}
            {ranked.slice(0, limit).map(({ city, area }, i) => {
              const { place } = city;
              const context = <FinderContext area={area} place={place} noc={s.noc} regulation={regulation.data} />;
              if ('model' in city) return <Result key={place.id} city={city} rank={i + 1} budgetLink={budgetLink(place.id)}>{context}</Result>;
              if (!city.value) return null;
              return <article key={place.id} className="finder-result">
                <div className="finder-line">
                  <h3 className="h3"><Link to={'/place/' + place.id}>{place.name}, {place.province}</Link></h3>
                  <strong>{city.value.value.toFixed(1)}%</strong>
                </div>
                <p>{orders[order]} · {city.value.geo.name} municipality
                  {city.value.flags?.includes('use_with_caution') && <span className="finder-warn"> · {city.value.note}</span>}</p>
                {city.income && <p>Median after-tax household income · {formatCAD(city.income.value)} in 2020
                  {city.income.flags?.includes('use_with_caution') && <span className="finder-warn"> · {city.income.note}</span>}</p>}
                {context}
                <Link className="link" to={'/budget?place=' + place.id}>Build a budget for {place.name} →</Link>
              </article>;
            })}
            {ranked.length > limit && <button className="link" onClick={() => setLimit(limit + 10)}>
              Show {Math.min(10, ranked.length - limit)} more places
            </button>}
          </>}
        </section>
      </div>
    </div>
  );
}
