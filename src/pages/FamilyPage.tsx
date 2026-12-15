import { lazy, Suspense, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePageTitle } from '../lib/hooks';
import { useExplorer } from '../data/explorer';
import { useJSON } from '../data/useJSON';
import { provinceName } from '../lib/places';
import { formatCAD } from '../lib/format';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Button } from '../components/ui/Button';
import { NumberField } from '../components/budget/NumberField';
import { buildModel, MAX_HOUSEHOLD, publicBudgetParams, useScenario } from '../components/budget/scenario';
import { studentRates } from '../components/budget/studentRates';
import type { StudentBudgetData } from '../types/study-costs';
import { albertaFees, centreSurvey, familyPrograms, healthCards, reviewed, schoolSurvey } from '../data/familyPrograms';
import { familyScenario, feeReference, initialHousehold, minimumAdults, totalCare } from '../model/family';
import ChildBenefit from '../components/family/ChildBenefit';
import FamilyCities from '../components/family/FamilyCities';
import '../styles/budget.css';
import '../styles/family.css';

const SchoolsMap = lazy(() => import('../components/family/SchoolsMap'));
const options = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) =>
  <option key={i} value={i + from}>{i + from}</option>);

export default function FamilyPage() {
  usePageTitle('Family & Children');
  const core = useExplorer();
  const [params] = useSearchParams();
  const [s, update] = useScenario();
  const study = useJSON<StudentBudgetData>(s.student ? 'study/student-budget.json' : null);
  const places = [...core.places].sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const [destination, setDestination] = useState(params.get('place') ?? s.placeId);
  const place = core.placeById.get(destination ?? '') ?? core.placeById.get('calgary') ?? places[0];
  const picker = useRef<HTMLSelectElement>(null);
  const { province } = place;
  const program = familyPrograms[province];
  const minAdults = minimumAdults(s);
  const [adults, setAdults] = useState(() => initialHousehold(s).adults);
  const [ages, setAges] = useState(() => Array<number>(initialHousehold(s).count).fill(3));
  const [days, setDays] = useState(20);
  const [manual, setManual] = useState(s.user.childcare !== undefined);
  const [quote, setQuote] = useState<number | null>(s.user.childcare ?? null);
  const [extra, setExtra] = useState(s.user.children !== undefined);
  const [activities, setActivities] = useState<number | null>(s.user.children ?? null);
  const [mapOpen, openMap] = useState(false);
  const [applied, setApplied] = useState(false);
  const estimate = totalCare(province, ages, days);
  const care = manual ? quote : estimate;
  const activityCost = extra ? activities : null;
  const scenario = extra && activities === null ? null : familyScenario(s, place.id, adults, ages.length, care, activityCost);
  const result = scenario && buildModel(core, place, scenario, {
    studyRates: studentRates(study.data, province, scenario.study.level),
  }).result;
  const saved = applied && scenario && s.placeId === place.id && s.household === adults + ages.length
    && 'childCount' in s && s.childCount === ages.length
    && s.user.childcare === care && (s.user.children ?? null) === activityCost;
  function choose(id: string) {
    setDestination(id);
    picker.current?.focus({ preventScroll: true });
    picker.current?.scrollIntoView({ block: 'center' });
  }
  return <div className="page family">
    <SectionHeader level={1} kicker="Relocation planner" title="Family & Children"
      dek="Estimate child care, check benefits and find schools before choosing where to live." />
    <nav className="family-nav" aria-label="Family planning">
      <a href="#care">Child care</a>
      <a href="#benefits">Benefits</a>
      <a href="#coverage">Health coverage</a>
      <a href="#schools">School map</a>
      <a href="#family-cities">City matches</a>
    </nav>
    <section className="family-section" id="care">
      <div className="family-stack family-form">
        <h2 className="h2">Your household</h2>
        <label className="field">Destination
          <select ref={picker} value={place.id} onChange={e => setDestination(e.target.value)}>
            {places.map(p => <option value={p.id} key={p.id}>{p.name}, {p.province}</option>)}
          </select>
        </label>
        {minAdults >= MAX_HOUSEHOLD ? <p role="status">
          All {MAX_HOUSEHOLD} household members have salary entries. To include a child, remove an earner in <Link className="link" to="/budget">Budget</Link>.
          You can still explore care fees and benefits below.
        </p> : <>
        <div className="family-pair">
          <label className="field">Adults
            <select value={adults} onChange={e => setAdults(Number(e.target.value))}>
              {options(minAdults, MAX_HOUSEHOLD - ages.length)}
            </select>
          </label>
          <label className="field">Children
            <select value={ages.length} onChange={e => setAges(Array.from({ length: Number(e.target.value) }, (_, i) => ages[i] ?? 3))}>
              {options(1, MAX_HOUSEHOLD - adults)}
            </select>
          </label>
        </div>
        <p className="family-note">Up to {MAX_HOUSEHOLD} people. {minAdults > 1 && 'Keep enough adults for the earners and occupations in Budget. '}Select each child’s age for this estimate.</p>
        </>}
        <div className="family-pair">
          {ages.map((age, i) => <label key={i} className="field">Child {i + 1} age in years
            <select value={age} onChange={e => setAges(ages.map((a, index) => index === i ? Number(e.target.value) : a))}>
              {options(0, 17)}
            </select>
          </label>)}
          {ages.some(a => a >= 6 && a <= 12) && <label className="field">School care days per month
            <select value={days} onChange={e => setDays(Number(e.target.value))}>{options(1, 31)}</select>
          </label>}
        </div>
        <label className="family-check">
          <input type="checkbox" checked={manual} onChange={e => setManual(e.target.checked)} />
          Use my own monthly child care total
        </label>
        {manual && <NumberField label="Child care for all children" value={quote} onChange={setQuote}
          hint="Enter 0 for no paid care. Include approved reductions once. A manual amount stays fixed across destinations." />}
        <label className="family-check">
          <input type="checkbox" checked={extra} onChange={e => setExtra(e.target.checked)} />
          Include school and activity costs
        </label>
        {extra && <NumberField label="School and activities per month" value={activities} onChange={setActivities}
          hint="Only include costs outside your household’s food, clothing and transport budget." />}
      </div>
      <div className="family-stack">
        <div className="family-callout" aria-live="polite">
          <span className="label">{place.name}, {province} · Children’s monthly costs</span>
          <strong className="family-figure">{scenario ? formatCAD(scenario.user.childcare + (activityCost ?? 0), 2) : 'Incomplete'}</strong>
          {scenario && <p>{formatCAD(care, 2)} {manual ? 'entered' : 'estimated'} for child care
            {extra && ' + ' + formatCAD(activityCost, 2) + ' for school and activities'}</p>}
          {result && <p>{result.missingRequiredRecurring.length
            ? 'Complete the missing household costs in Budget.'
            : 'Household spending including these costs · ' + formatCAD(result.monthlySpending, 2) + '/mo'}</p>}
        </div>
        <h2 className="h3">Child care in {provinceName(province)}</h2>
        {ages.map((age, i) => {
          const ref = feeReference(province, age, days);
          return <div className="family-row" key={i}>
            <div className="family-between">
              <strong>Child {i + 1} · Age {age}</strong>
              <strong>{ref?.amount == null ? 'No estimate' : formatCAD(ref.amount, 2) + '/mo'}</strong>
            </div>
            <p className="family-note">{!ref ? 'Outside the selected age groups.'
              : ref.amount === null ? ref.band + ' · Survey estimate too unreliable to publish.'
              : ref.daily !== undefined ? <>April 2024 school care · {formatCAD(ref.daily, 2)} × {days} days · {ref.band}</>
              : <>2025 full-time centre care · {ref.band}{ref.range && ' · 95% confidence interval ' + formatCAD(ref.range[0]) + '–' + formatCAD(ref.range[1])}</>}
              {ref?.caution && ' · Use with caution'}</p>
          </div>;
        })}
        <p className="family-note">Historical benchmarks for {provinceName(province)}. Check availability, hours and current fees with a provider. {manual ? 'Your entered total replaces the survey figures.' : 'The estimate uses the survey figures above.'}</p>
        <p>{program.subsidy} <a href={program.subsidyUrl} className="link">Check child care support</a></p>
        {province === 'AB' && ages.some(a => a < 6) && <p>Alberta charges $326.25 a month for eligible full-time care at funded daycares and family day homes from 100 hours a month. Check age, kindergarten and fee rules, then enter your quote. <a href={albertaFees} className="link">Alberta fees</a></p>}
        <details>
          <summary>Child care sources and assumptions</summary>
          <p>For ages 0–5 we use the 2025 mean monthly parental expense for full-time centre care, preschool or CPE at 30+ hours a week. The confidence interval describes uncertainty in that mean.</p>
          <p>For ages 6–12 attending school, we multiply providers’ average non-zero school-age fee in April 2024 by your selected days. Age definitions vary. Use your own total for other arrangements or mixed schedules.</p>
          <p>Statistics Canada · <a className="link" href={centreSurvey}>42-10-0053-01</a> and <a className="link" href={schoolSurvey}>42-10-0071-01</a> · Reviewed {reviewed}. Program changes can make historical expenses differ substantially from current fees.</p>
        </details>
        {estimate === null && !manual && <p role="status">Choose your own monthly child care total to cover the missing estimates.</p>}
        {adults < minAdults && <p role="alert">Your budget changed. Select enough adults for your earners and occupations.</p>}
        <p className="family-note">Applying replaces the destination, household size, child count and both children’s expense lines. Removing activities clears that line. The amounts stay fixed across cities in Budget until you change them. Ages and benefit details are never saved.</p>
        <Button variant="accent" disabled={!scenario} onClick={() => {
          if (!scenario) return;
          update(prev => familyScenario(prev, place.id, adults, ages.length, care, activityCost) ?? prev);
          setApplied(true);
        }}>Apply to Budget</Button>
        {saved && <p role="status">Applied to your household. <Link className="link" to={'/budget?' + publicBudgetParams(s)}>Review budget →</Link></p>}
      </div>
    </section>
    <ChildBenefit ages={ages} province={province} />
    <section id="coverage" className="family-section">
      <div className="family-stack">
        <h2 className="h2">Health coverage</h2>
        <p className="family-note">For new permanent residents arriving directly from abroad · {provinceName(province)}</p>
      </div>
      <div className="family-stack">
        <p><strong>{program.health}</strong></p>
        <p>Verify each family member’s start date and arrange interim coverage for any gap. Work and study permits, exceptions for children and moves within Canada have separate rules.</p>
        <p><a href={program.healthUrl} className="link">Canada Health Act report 2024–25</a> · Sections 3 and 4 · Reviewed {reviewed}
          {' · '}<a href={healthCards} className="link">Contact your health plan</a></p>
      </div>
    </section>
    <section id="schools" className="family-section">
      <div className="family-stack">
        <h2 className="h2">BC public schools</h2>
        <p>Explore school locations and administrative districts. Attendance boundaries and available places depend on the school and address.</p>
        {province !== 'BC' && <p className="family-note">The map covers British Columbia only. We have no district layer for {provinceName(province)}.</p>}
      </div>
      {province === 'BC' || mapOpen
        ? <Suspense fallback={<p role="status">Loading schools…</p>}><SchoolsMap key={place.id} place={place} /></Suspense>
        : <Button onClick={() => openMap(true)}>Explore the BC map</Button>}
    </section>
    <FamilyCities core={core} choose={choose} />
  </div>;
}
