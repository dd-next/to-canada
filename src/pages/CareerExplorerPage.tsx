import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePageTitle } from '../lib/hooks';
import { formatCAD, formatPeriod, cleanGeoName } from '../lib/format';
import { PROVINCE_ORDER, provinceName } from '../lib/places';
import { occupationProfilePath } from '../lib/occupationLinks';
import { useExplorer } from '../data/explorer';
import { useJSON } from '../data/useJSON';
import { buildModel, mbmRegionName, MAX_HOUSEHOLD, rentArea, rentLabel, UNIT_TYPES, useScenario, type UnitType } from '../components/budget/scenario';
import { NumberField } from '../components/budget/NumberField';
import { RentBasisControl } from '../components/budget/RentBasisControl';
import { OccupationFinder } from '../components/jobs/OccupationFinder';
import { CareerMarkets, Employers } from '../components/jobs/CareerMarkets';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Disclosure } from '../components/ui/Disclosure';
import { Select } from '../components/ui/Select';
import { Button } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { SourceNote } from '../components/ui/SourceNote';
import { careerCities, careerHousehold, offerBudget, type CareerCity, type CareerScenario } from '../model/careers';
import type { CoreData } from '../data/core';
import type { Occupation, Place, WageTable } from '../types/contract';
import type { OutlookTable } from '../types/outlooks';
import type { StudentBudgetData } from '../types/study-costs';
import '../styles/budget.css';
import '../styles/careers.css';

type Offer = ReturnType<typeof offerBudget>;
type Apply = (choice: Offer) => void;
const placeName = (place: Place) => place.name + ', ' + place.province;
const placeChoices = (core: CoreData) => core.places.map(p => ({ label: placeName(p), value: p.id })).sort((a, b) => a.label.localeCompare(b.label));

function MonthlyFigures({ choice }: { choice: Offer }) {
  return <dl className="careers__figures">
    <div><dt>Take-home</dt><dd>{formatCAD(choice.income, 2)}</dd></div>
    <div><dt>Spending</dt><dd>{formatCAD(choice.expenses, 2)}</dd></div>
    <div><dt>Balance</dt><dd className={(choice.balance ?? 0) < 0 ? 'careers__warning' : undefined}>{formatCAD(choice.balance, 2)}</dd></div>
  </dl>;
}

function CostNote({ model }: { model: ReturnType<typeof buildModel> }) {
  const { rent, result } = model;
  const basket = model.mbm.find(m => m.obs)?.obs;
  return <div className="careers__note">
    {model.buying ? 'Your ownership costs' : <>
      {rent.overridden ? 'Your rent' : rentLabel[rent.basis]} · {rent.unit} · {formatCAD(rent.value)}
      {!rent.overridden && rent.sourced && <> · {rentArea(rent.sourced)} · {formatPeriod(rent.sourced.period)}
        {rent.sourced.flags?.includes('use_with_caution') && ' · Use with caution'}</>}
    </>}
    {basket && <> · {mbmRegionName(model.mbm)} basket · {basket.period}</>}
    {result.missingRequiredRecurring.length > 0 && <p className="careers__warning">Missing monthly costs · {result.missingRequiredRecurring.join(', ')}</p>}
    {result.missingOneTime.length > 0 && <p className="careers__warning">Missing arrival costs · {result.missingOneTime.join(', ')}</p>}
    {(result.savingsAfterArrival ?? 0) < 0 && <p className="careers__warning">Savings fall short on arrival.</p>}
  </div>;
}

function ApplyChoice({ choice, apply, label }: { choice: Offer; apply: Apply; label: string }) {
  return <Button size="sm" onClick={() => apply(choice)} disabled={!choice.fits || choice.income === null}>{label}</Button>;
}

function CityRow({ city, apply, inspect }: { city: CareerCity; apply: Apply; inspect: () => void }) {
  const { place, roles } = city;
  return <article className="careers__city">
    <div>
      <h3 className="h3"><Link to={'/place/' + place.id}>{placeName(place)}</Link></h3>
      {city.reason && <p className="careers__warning">Unranked · {city.reason}</p>}
      {roles.map(({ noc, monthly, annual, wage, outlook }, i) => (
        <div className="careers__role" key={i}>
          <Link className="link" to={occupationProfilePath(noc, place.id)}>NOC {noc}</Link>
          <strong>{outlook?.label ?? 'Outlook unavailable'}</strong>
          {outlook && <span>{cleanGeoName(outlook.geo.name)} {outlook.fallback ? 'province-wide' : 'region'}</span>}
          <span>{annual === null ? 'Pay unavailable' : formatCAD(annual) + ' gross/year · ' + formatCAD(monthly, 2) + ' net/month'}</span>
          {wage && <small>{cleanGeoName(wage.geo.name)} {wage.fallback ? 'province-wide' : 'region'} · {formatPeriod(wage.referencePeriod)} · {wage.methodology ?? 'Method unavailable'}</small>}
        </div>
      ))}
    </div>
    <div className="careers__cost">
      <MonthlyFigures choice={city} />
      <CostNote model={city.model} />
      <div className="cluster">
        <ApplyChoice choice={city} apply={apply} label={'Use ' + place.name + ' pay'} />
        <Button size="sm" variant="ghost" onClick={inspect}>Inspect market</Button>
      </div>
    </div>
  </article>;
}

function CityMatches({ rows, apply, inspect, wages, outlooks }: {
  rows: CareerCity[]; apply: Apply; inspect: (place: Place) => void; wages: WageTable; outlooks: OutlookTable;
}) {
  const [province, setProvince] = useState('');
  const [limit, setLimit] = useState(6);
  const visible = rows.filter(r => !province || r.place.province === province);
  const ranked = visible.filter(r => !r.reason).length;
  return <section className="careers__section">
    <SectionHeader title={rows[0]?.roles.length === 2 ? 'Where could you both work?' : 'Where could you work?'} dek="Compare the monthly budget at local median pay. Places with a full set of regional outlooks, pay and costs appear first."
      actions={<Select label="Province or territory" value={province} onChange={v => { setProvince(v); setLimit(6); }}
        options={[{ value: '', label: 'Across Canada' }, ...PROVINCE_ORDER.map(code => ({ label: provinceName(code), value: code }))]} />} />
    <p role="status"><strong>{ranked} of {visible.length} places ranked.</strong> For two earners we compare the weaker Job Bank outlook first, then the stronger. Ties are alphabetical. Provincial outlooks and places with a cash shortfall on arrival remain unranked.</p>
    <p className="careers__note">Job Bank medians cover employed workers. Hourly wages assume 37.5 hours for 52 weeks. Methods and periods vary, so pay does not determine the order.</p>
    <SourceNote sourceId={outlooks.sourceId} period={outlooks.edition} />
    <SourceNote sourceId={wages.sourceId} />
    {visible.slice(0, limit).map(row => <CityRow city={row} key={row.place.id} apply={apply} inspect={() => inspect(row.place)} />)}
    {limit < visible.length && <Button onClick={() => setLimit(limit + 12)}>Show more places ({visible.length - limit} left)</Button>}
  </section>;
}

interface OfferDraft { placeId: string; gross: number | null; partner: number | null }

function Offers({ core, base, study, apply }: { core: CoreData; base: CareerScenario; study?: StudentBudgetData; apply: Apply }) {
  const options = placeChoices(core);
  const [drafts, setDrafts] = useState<OfferDraft[]>(() => [
    { placeId: base.placeId ?? '', gross: null, partner: null },
    { placeId: '', gross: null, partner: null },
  ]);
  const choices = drafts.map(draft => {
    const place = core.placeById.get(draft.placeId);
    return place && offerBudget(core, base, place, base.secondNoc ? [draft.gross, draft.partner] : [draft.gross], study);
  });
  const [a, b] = choices;
  const delta = a?.balance != null && b?.balance != null ? (Math.round(a.balance * 100) - Math.round(b.balance * 100)) / 100 : null;
  return <section className="careers__section">
    <SectionHeader title="Compare two offers" dek="Enter annual gross salaries for each destination. Include zero for a partner who will have no earnings. Draft offers stay on this page until you apply one." />
    <div className="careers__cols">
      {drafts.map((draft, i) => {
        const choice = choices[i];
        const patch = (change: Partial<OfferDraft>) => setDrafts(prev => prev.map((d, j) => i === j ? { ...d, ...change } : d));
        const label = 'Offer ' + (i === 0 ? 'A' : 'B');
        return <article className="careers__offer" key={label}>
          <h3 className="h3">{label}</h3>
          <Select label={label + ' · City'} value={draft.placeId} options={[{ value: '', label: 'Choose a city' }, ...options]}
            onChange={placeId => patch({ placeId })} />
          <NumberField label={label + ' · Annual salary'} value={draft.gross} onChange={gross => patch({ gross })} required />
          {base.secondNoc && <NumberField label={label + ' · Partner’s annual salary'} value={draft.partner} onChange={partner => patch({ partner })} required />}
          {choice && <>
            <MonthlyFigures choice={choice} />
            {choice.pay.length === 2 && <p className="careers__note">Monthly take-home by person · {choice.pay.map(p => formatCAD(p, 2)).join(' + ')}</p>}
            <CostNote model={choice.model} />
            <ApplyChoice choice={choice} apply={apply} label={'Use ' + label} />
          </>}
        </article>;
      })}
    </div>
    <p className="careers__difference" role="status">{delta === null ? 'Complete both offers and monthly costs to compare balances.'
      : delta === 0 ? 'Both offers leave the same monthly balance.'
      : <>Offer {delta > 0 ? 'A' : 'B'} leaves <strong>{formatCAD(Math.abs(delta), 2)} more per month</strong> after spending.</>}</p>
  </section>;
}

type View = 'cities' | 'offers' | 'market' | 'employers';

export default function CareerExplorerPage() {
  usePageTitle('Career Explorer');
  const core = useExplorer();
  const occupations = useJSON<Occupation[]>('occupations.json');
  const wages = useJSON<WageTable>('wages.json');
  const outlooks = useJSON<OutlookTable>('outlooks.json');
  const [stored, setScenario] = useScenario();
  const [params] = useSearchParams();
  const [view, setView] = useState<View>('cities');
  const [draft, setDraft] = useState<CareerScenario>(() => ({
    ...stored, noc: params.get('noc') ?? stored.noc,
    secondNoc: params.get('secondNoc') ?? (stored as CareerScenario).secondNoc ?? null,
    placeId: core.placeById.has(params.get('place') ?? '') ? params.get('place') : stored.placeId,
  }));
  const [focus, setFocus] = useState(0);
  const [applied, setApplied] = useState<Offer | null>(null);
  const [marketPlace, setMarketPlace] = useState(draft.placeId ?? '');
  const study = useJSON<StudentBudgetData>(stored.student ? 'study/student-budget.json' : null);
  const primary = occupations.data?.find(o => o.noc === draft.noc);
  const partner = occupations.data?.find(o => o.noc === draft.secondNoc);
  const scenario = useMemo(() => ({
    ...stored, noc: primary?.noc ?? null, secondNoc: partner?.noc ?? null,
    placeId: draft.placeId, taxYear: draft.taxYear ?? 2026, rentBasis: draft.rentBasis, unit: draft.unit,
    household: careerHousehold({ ...stored, household: draft.household, secondNoc: partner?.noc ?? null }),
  }), [stored, primary, partner, draft]);
  const cities = useMemo(() => wages.data && outlooks.data ? careerCities(core, scenario, wages.data, outlooks.data, study.data) : [],
    [core, scenario, wages.data, outlooks.data, study.data]);
  const place = core.placeById.get(marketPlace) ?? cities[0]?.place ?? core.placeById.get('toronto') ?? core.places[0];
  const current = focus === 1 && partner ? partner : primary;
  const update = (change: Partial<CareerScenario>) => {
    setDraft(d => ({ ...d, ...change }));
    setApplied(null);
  };
  const apply = (choice: Offer) => {
    setScenario(() => choice.scenario);
    setApplied(choice);
    setMarketPlace(choice.place.id);
    document.getElementById('career-views')?.scrollIntoView({ block: 'start' });
  };
  const inspect = (p: Place) => {
    setMarketPlace(p.id);
    setView('market');
    document.getElementById('career-views')?.scrollIntoView({ block: 'start' });
  };
  const chooseRole = (index: number, noc: string | null) => {
    update(index ? { secondNoc: noc } : { noc });
    setFocus(noc ? index : 0);
  };
  const needsMarket = view === 'market' || view === 'employers';
  const validHousehold = scenario.household <= MAX_HOUSEHOLD;
  return <div className="page careers">
    <SectionHeader level={1} kicker={<Link className="link" to="/jobs">← Jobs</Link>} title="Career Explorer"
      dek="Choose one or two occupations to see where you could work, what you could earn and how much your household might keep." />
    <div className="careers__cols">
      {[primary, partner].map((role, i) => <OccupationFinder key={i} occupations={occupations.data} loading={occupations.loading}
        error={occupations.error} selectedNoc={role?.noc ?? null} onChange={noc => chooseRole(i, noc)}
        label={i ? 'Partner’s occupation · optional' : 'Your occupation'}
        hint={role ? 'NOC ' + role.noc + ' · TEER ' + role.teer : i ? 'Add a second earner to compare local prospects.' : 'Search by title or five-digit NOC code.'} />)}
    </div>
    {!primary && !partner && <div className="cluster">
      <Button size="sm" onClick={() => update({ noc: '21222', secondNoc: '42202' })}>Try an IT project manager and an early childhood educator</Button>
      <span className="careers__note">Project managers have different NOC codes by field.</span>
    </div>}
    <Disclosure summary={scenario.household + ' in household · ' + (scenario.buying ? 'Buying' : scenario.unit + ' · ' + rentLabel[scenario.rentBasis]) + ' · ' + scenario.taxYear + ' payroll'}>
      <div className="careers__settings">
        <Select label="Household size" value={String(scenario.household)} onChange={v => update({ household: Number(v) })}
          options={Array.from({ length: MAX_HOUSEHOLD }, (_, i) => ({ label: String(i + 1), value: String(i + 1),
            disabled: i + 1 < (draft.childCount ?? 0) + (partner ? 2 : 1) }))} />
        <Select label="Tax year" value={String(scenario.taxYear)} onChange={v => update({ taxYear: v === '2027' ? 2027 : 2026 })}
          options={['2026', '2027'].map(value => ({ label: value, value }))} />
        {!scenario.buying && <>
          <Select label="Unit" value={scenario.unit} onChange={v => update({ unit: v as UnitType })} options={UNIT_TYPES.map(value => ({ label: value, value }))} />
          <RentBasisControl basis={scenario.rentBasis} unit={scenario.unit} onChange={rentBasis => update({ rentBasis })} />
        </>}
      </div>
      <p className="careers__note">Review children, work start months, costs, savings and other edits in <Link className="link" to="/budget">Budget</Link>. Individual salaries replace any manual household pay when you apply a choice.</p>
    </Disclosure>
    <div id="career-views">
      <SegmentedControl label="Career views" block value={view} onChange={setView} options={[
        { label: 'Cities', value: 'cities' }, { label: 'Offers', value: 'offers' },
        { label: 'Market', value: 'market' }, { label: 'Employers', value: 'employers' },
      ]} />
    </div>
    {applied && <div className="careers__saved" role="status">
      <strong>Budget updated for {placeName(applied.place)} · {formatCAD(applied.income, 2)} net/month.</strong>
      <Link className="link" to="/budget">Review first year</Link>
      <Link className="link" to="/plan">Save in My Canada Plan →</Link>
    </div>}
    {(view === 'cities' || view === 'offers') && <>
      <p className="careers__note">Monthly CAD once all earners start, before any later rent or pay changes. We estimate deductions separately for full-year residents with basic credits. {scenario.taxYear === 2027 && 'Some 2027 rules are proposed. '}
        Your budget edits and savings carry over. Applying pay replaces current earnings and keeps the start months. <Link className="link" to="/budget">Edit expenses and timing</Link></p>
      {!validHousehold && <p role="alert">Your household would exceed {MAX_HOUSEHOLD} people. Review the household in Budget before applying two incomes.</p>}
      {study.error && <p role="alert">Study costs could not be loaded. Check tuition and fees in Budget.</p>}
    </>}
    {view === 'cities' && (!primary ? <p>Choose your occupation above to see city matches.</p>
      : wages.error || outlooks.error ? <p role="alert">Wages or outlooks could not be loaded. Try reloading the page.</p>
      : !wages.data || !outlooks.data || study.loading ? <p role="status">Loading pay, outlooks and costs…</p>
      : <CityMatches rows={cities} wages={wages.data} outlooks={outlooks.data} apply={apply} inspect={inspect} />)}
    <div hidden={view !== 'offers'}>
      <Offers core={core} base={scenario} study={study.data} apply={apply} />
    </div>
    {needsMarket && <div className="careers__cols">
      <Select label="Market to inspect" value={place.id} options={placeChoices(core)} onChange={setMarketPlace} />
      {primary && partner && <Select label="Occupation to inspect" value={String(focus)} onChange={v => setFocus(Number(v))}
        options={[primary, partner].map((o, i) => ({ label: o.title, value: String(i) }))} />}
    </div>}
    {view === 'market' && (!current ? <p>Choose an occupation to see pay, vacancy trends and licensing.</p>
      : <CareerMarkets place={place} role={current} occupations={occupations.data ?? []} wages={wages} outlooks={outlooks}
          year={scenario.taxYear} choose={noc => chooseRole(focus, noc)} />)}
    {view === 'employers' && <Employers key={current?.noc} role={current} place={place} />}
  </div>;
}
