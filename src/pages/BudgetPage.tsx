import { Link } from 'react-router-dom';
import { YearProjection } from '../components/budget/YearProjection';
import { DepositControl, DrivingEstimate, PriceExamples, MoveInRents } from '../components/budget/LocalCosts';
import { Payroll } from '../components/budget/Payroll';
import { usePageTitle } from '../lib/hooks';
import { studyReviewCurrent } from '../lib/studyReview';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useJSON } from '../data/useJSON';
import { OfficialLink, StudentArrival, StudentMinimum, StudentRecurring } from '../components/budget/StudentBudget';
import { studentRates } from '../components/budget/studentRates';
import type { StudentBudgetData } from '../types/study-costs';
import type { StudentInputs } from '../model/student';
import { useExplorer } from '../data/explorer';
import { BudgetResults } from '../components/budget/BudgetResults';
import { HouseholdBenchmark } from '../components/budget/HouseholdBenchmark';
import { GrossBenchmark } from '../components/budget/GrossBenchmark';
import { NumberField } from '../components/budget/NumberField';
import { OriginBadge } from '../components/budget/Provenance';
import { RentLine } from '../components/budget/RentLine';
import { RentBasisControl } from '../components/budget/RentBasisControl';
import {
  buildModel,
  decodeScenario,
  DEFAULT_SCENARIO,
  hasSharedNumbers,
  MBM_LINES,
  mbmAssumption,
  mbmCaveat,
  mbmRegionName,
  arrivalLines,
  OWNER_LINES,
  TRANSPORT_LINES,
  rentKey,
  sanitizeScenario,
  stripSharedNumbers,
  UNIT_TYPES,
  USER_LINES,
  useScenario,
  type Scenario,
  type RentBasis,
  type UnitType,
} from '../components/budget/scenario';
import { ShareBox } from '../components/budget/ShareBox';
import { Button } from '../components/ui/Button';
import { Combobox, type ComboOption } from '../components/ui/Combobox';
import { Disclosure } from '../components/ui/Disclosure';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { SourceNote } from '../components/ui/SourceNote';
import { Badge } from '../components/ui/Badge';
import { ROOM_NOTE, unitTypeButton, unitTypeSlug } from '../lib/layers';
import { describeMatch, provinceName, searchPlaces } from '../lib/places';
import { useUrlState } from '../lib/state';
import type { Place } from '../types/contract';
import '../styles/budget.css';

const SHARE_PATCH = { scenario: null, hh: null, income: null, savings: null, rent: null } as const;

export default function BudgetPage() {
  const title = 'Arrival budget';
  usePageTitle(title);
  const core = useExplorer();
  const [params, updateUrl] = useUrlState();
  const [stored, setScenario] = useScenario();
  const [fromLink, setFromLink] = useState(false);

  // URL -> scenario, once on arrival: a shared link carries numbers; ?place= alone only picks the place.
  useEffect(() => {
    setScenario((s) => decodeScenario(params, s));
    if (hasSharedNumbers(params)) {
      setFromLink(true);
      const patch: Record<string, null> = { ...SHARE_PATCH };
      const probe = new URLSearchParams(params);
      stripSharedNumbers(probe);
      for (const k of params.keys()) if (!probe.has(k)) patch[k] = null;
      updateUrl(patch, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const placeParam = params.get('place');
  const urlPlace = placeParam && core.placeById.has(placeParam) ? placeParam : null;
  useEffect(() => {
    if (urlPlace && urlPlace !== stored.placeId) setScenario((s) => ({ ...s, placeId: urlPlace }));
  }, [urlPlace, stored.placeId, setScenario]);

  const placeId = urlPlace ?? (stored.placeId && core.placeById.has(stored.placeId) ? stored.placeId : null);
  const s: Scenario = useMemo(() => ({ ...stored, placeId }), [stored, placeId]);
  const place = placeId ? (core.placeById.get(placeId) ?? null) : null;
  const patch = useCallback((p: Partial<Scenario>) => setScenario((x) => ({ ...x, ...p })), [setScenario]);

  const studentData = useJSON<StudentBudgetData>(s.student ? 'study/student-budget.json' : null);
  const model = useMemo(() => buildModel(core, place, s, { studyRates: studentRates(studentData.data, place?.province, s.study.level) }),
    [core, place, s, studentData.data]);
  const editStudy = (changes: Partial<StudentInputs>) => setScenario(x => ({ ...x, study: { ...x.study, ...changes } }));
  const { result, rent, mbm } = model;
  const chooseRentBasis = (rentBasis: RentBasis) => {
    patch({ rentBasis });
    updateUrl({ rentBasis }, { replace: true });
  };

  // ---- place picker
  const placeOption = useCallback((p: Place): ComboOption<Place> => ({ key: p.id, label: p.name, item: p, description: `${p.statLabel} · ${provinceName(p.province)}` }), []);
  const search = useCallback(
    (q: string): ComboOption<Place>[] =>
      q.trim()
        ? searchPlaces(core.places, q, 12).map((m) => ({ key: m.place.id, label: m.place.name, item: m.place, description: describeMatch(m) }))
        : [...core.places].sort((a, b) => a.name.localeCompare(b.name)).map(placeOption),
    [core.places, placeOption],
  );
  const choosePlace = (o: ComboOption<Place> | null) => {
    patch({ placeId: o ? o.key : null });
    updateUrl({ place: o ? o.key : null }, { replace: true });
  };

  const region = mbmRegionName(mbm);
  const caveat = mbmCaveat(mbm, place);
  const mbmPeriod = mbm.find((m) => m.obs)?.obs?.period;
  const setRecord = (field: 'mbm' | 'user' | 'oneTime', id: string, v: number | null) =>
    setScenario((x) => {
      const rec = { ...x[field] };
      if (v === null) delete rec[id];
      else rec[id] = v;
      return { ...x, [field]: rec };
    });

  const monthlyFields = (lines: readonly { id: string; label: string }[], required = false) => (
    <div className="budget__lines">
      {lines.map(({ id, label }) => (
        <NumberField key={id} required={required} label={label} value={s.user[id] ?? null}
          onChange={(v) => setRecord('user', id, v)}
          badge={s.user[id] !== undefined ? <OriginBadge origin="user" /> : required ? <Badge variant="missing">Required</Badge> : undefined} />
      ))}
    </div>
  );

  const [reset, setReset] = useState(0);
  const clearAll = () => {
    setReset(x => x + 1);
    setScenario(x => ({ ...DEFAULT_SCENARIO, placeId, student: x.student }));
    setFromLink(false);
    updateUrl({ noc: null, unit: null, rentBasis: null }, { replace: true });
  };

  return (
    <div className="page budget">
      <header className="page-header">
        <SectionHeader
          level={1}
          kicker="Budget"
          title={title}
          dek="See how far your savings could go in a new city. Add each salary and start month, adjust local costs and test your first year."
        />
        <p className="budget__privacy">
          <strong>Your numbers are stored in this browser by default.</strong> Choose “Share these numbers” to create a link that carries your scenario to another browser.
          {' '}<Link className="link" to="/family">Estimate child care</Link> · <Link className="link" to="/plan">Save or print your plan</Link>
        </p>
        {fromLink && (
          <p className="budget__notice" role="status">
            You opened a shared link, so these inputs came from it. <button type="button" className="linkbtn" onClick={clearAll}>Clear all numbers</button>
          </p>
        )}
      </header>

      <div className="budget__layout" key={reset}>
        <section className="budget__sit panel" aria-labelledby="sit-h">
          <h2 id="sit-h" className="h3">
            <span className="step-number">1</span> · Where and who
          </h2>
          <div className="budget__fields">
            <Combobox
              label="Place you are moving to"
              placeholder="Search a city or town"
              search={search}
              selected={place ? placeOption(place) : null}
              onSelect={choosePlace}
              openOnFocus
              hint={place ? `Statistics describe the ${place.statLabel}.` : 'Rent and cost estimates come from this place.'}
              emptyMessage={(q) => <>No place matches “{q}”.</>}
            />
            <div className="field">
              <span className="field__label label" id="hh-l">
                People in your household
              </span>
              <SegmentedControl
                label="People in your household"
                options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) }))}
                value={String(s.household)}
                onChange={(v) => setScenario(x => sanitizeScenario({ ...x, household: Number(v) }))}
                block
              />
              {(s.childCount !== null || s.earners.length > 1) && <p className="field__hint">
                {s.childCount !== null && <>{s.childCount} {s.childCount === 1 ? 'child' : 'children'} in this plan. </>}
                Reducing the number of adults removes extra earners.
              </p>}
            </div>
            <div className="field">
              <span className="field__label label">Housing plan</span>
              <SegmentedControl label="Housing plan" block
                options={[{ value: 'rent', label: 'Rent' }, { value: 'buy', label: 'Buy' }]}
                value={s.buying ? 'buy' : 'rent'} onChange={v => patch({ buying: v === 'buy' })} />
            </div>
            {!s.buying && <div className="field">
              <span className="field__label label">Housing you would rent</span>
              <SegmentedControl
                label="Housing type by bedrooms"
                options={UNIT_TYPES.map((u) => ({ value: u, label: unitTypeButton(u), title: u }))}
                value={s.unit}
                onChange={(v) => { patch({ unit: v as UnitType }); updateUrl({ unit: unitTypeSlug(v) }, { replace: true }); }}
                block
              />
              <p className="field__hint">
                {s.unit === 'Room' ? ROOM_NOTE : s.unit === 'Studio' ? 'Studio / bachelor apartment' : s.unit}
                {s.unit === 'Room' && s.household > 1 && ' The rent covers one room. Enter the total rent your household expects to pay.'}
              </p>
            </div>}
            <div className="study-budget">
              <h3 className="h3">Coming to study</h3>
              <label><input type="checkbox" checked={s.student} onChange={e => {
                patch({ student: e.target.checked });
                updateUrl({ student: e.target.checked ? '1' : null }, { replace: true });
              }} /> Include tuition and study permit costs in this budget</label>
              {s.student && studentData.loading && <p role="status">Loading student costs…</p>}
              {s.student && studentData.error && <p role="alert">Student cost sources could not be loaded. Reload to see the full estimate.</p>}
            </div>
            <Payroll scenario={s} code={place?.province} patch={patch} total={model.inputs.takeHomeMonthly}
              spending={result.missingRequiredRecurring.length ? null : result.monthlySpending} />
            {s.student && model.inputs.takeHomeMonthly !== null && studentData.data && <p className="field__hint">{studyReviewCurrent(studentData.data.sources.work) ? <>Eligible students can work off campus up to {studentData.data.workHours} hours per week during regular academic sessions. Separate conditions apply during scheduled breaks.</> : 'Check the current off-campus work limits for your application.'} <OfficialLink source={studentData.data.sources.work}>IRCC off-campus work rules</OfficialLink></p>}
            <NumberField label="Savings on arrival" value={s.savings} onChange={(v) => patch({ savings: v })} hint="Available savings before the one-time costs in step 3. Count each expense only once." />
          </div>
        </section>

        <section className="budget__rec panel" aria-labelledby="rec-h">
          <h2 id="rec-h" className="h3">
            <span className="step-number">2</span> · Monthly costs
          </h2>
          {s.buying ? (
            <div className="budget__sub">
              <h3 className="label">Owning a home</h3>
              <p className="field__hint">Use your lender’s monthly payment and divide annual bills by 12. Enter 0 for charges already included or inapplicable. These amounts apply across cities. Add your down payment and closing costs in step 3.</p>
              {monthlyFields(OWNER_LINES, true)}
            </div>
          ) : <>
            <RentBasisControl basis={s.rentBasis} unit={s.unit} onChange={chooseRentBasis} />
            <RentLine
              onBasis={chooseRentBasis}
              info={rent}
              placeName={place?.name ?? null}
              onChange={(v) =>
                setScenario((x) => {
                  const key = rentKey(placeId, x.unit, x.rentBasis);
                  return { ...x, rent: v === null ? null : { key, value: v } };
                })
              }
              onReset={() => patch({ rent: null })}
            />
            <MoveInRents placeId={placeId} info={rent} apply={value => patch({ rent: { key: rentKey(placeId, s.unit, s.rentBasis), value } })} />
          </>}

          <div className="budget__sub">
            <h3 className="label">Everyday costs, estimated</h3>
            {region && <p className="budget__assume">
              <Badge variant="estimate" /> {mbmAssumption(region, s.household, mbm.find((m) => m.obs)?.obs?.referenceHouseholdSize ?? (place?.province === 'NU' ? 5 : 4), mbmPeriod)}{' '}
              Edit the amounts to match your household. Your edits apply across places until reset.
            </p>}
            {caveat && <p className="field__hint">{caveat}</p>}
            {!place && <p className="field__hint">Choose a place to load estimates, or type your own amounts.</p>}
            {place && mbm.every((m) => m.estimate === null) && <p className="field__hint">No basket values for {place.name} in this snapshot — enter your own amounts.</p>}
            <PriceExamples place={place} scenario={s} patch={patch} />
            <SegmentedControl label="Transportation costs" block
              options={[{ value: 'total', label: 'Transport total' }, { value: 'items', label: 'Transit and car' }]}
              value={s.itemizedTransport ? 'items' : 'total'} onChange={v => patch({ itemizedTransport: v === 'items' })} />
            {s.itemizedTransport && <>
              <p className="field__hint">These fares and vehicle costs replace the entire transportation line. Enter 0 for anything you do not use.</p>
              <DrivingEstimate scenario={s} patch={patch} />
              {monthlyFields(TRANSPORT_LINES, true)}
            </>}
            <div className="budget__lines">
              {MBM_LINES.map((l, i) => {
                if (s.itemizedTransport && l.id === 'transport') return null;
                const info = mbm[i];
                const over = s.mbm[l.id];
                const eff = over ?? info.estimate;
                return (
                  <div key={l.id} className="budget__line">
                    <NumberField
                      required
                      label={l.label}
                      value={eff}
                      onChange={(v) => setRecord('mbm', l.id, v)}
                      badge={eff === null ? <Badge variant="missing">Required</Badge> : <OriginBadge origin={over !== undefined ? 'user' : 'estimate'} />}
                    />
                    {over !== undefined && info.estimate !== null && (
                      <button type="button" className="linkbtn budget__reset" onClick={() => setRecord('mbm', l.id, null)}>
                        Reset to estimate (${Math.round(info.estimate).toLocaleString('en-CA')})
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {mbm.some((m) => m.obs) && <SourceNote sourceId={mbm.find((m) => m.obs)!.obs!.sourceId} period={mbmPeriod} periodType="year" />}
          </div>

          {model.study && <StudentRecurring settings={s.study} edit={editStudy} calculation={model.study} />}
          <div className="budget__sub">
            <h3 className="label">Your other monthly costs</h3>
            <p className="field__hint">
              Optional. Enter only expenses left out of the amounts above. Exclude insurance and loan payments already listed for a home or car.
              {!s.buying && <> Check the <a className="link" href="https://www.canada.ca/en/financial-consumer-agency/services/renting-first-apartment.html">Financial Consumer Agency of Canada’s renting guide</a> for other expenses.</>}
            </p>
            {monthlyFields(USER_LINES)}
          </div>
        </section>

        <section className="budget__one panel" aria-labelledby="one-h">
          <h2 id="one-h" className="h3">
            <span className="step-number">3</span> · One-time arrival costs
          </h2>
          <p className="field__hint">These payments come out of savings before the monthly runway starts. {s.buying ? 'Enter 0 for any purchase costs already paid.' : 'The first month of rent is already included in monthly spending.'}</p>
          {model.study && <StudentArrival settings={s.study} edit={editStudy} data={studentData.data} place={place} calculation={model.study} household={s.household} />}
          {!s.buying && <DepositControl scenario={s} code={place?.province} rent={rent.value} patch={patch} />}
          <div className="budget__lines">
            {arrivalLines(s).filter(l => l.id !== 'deposit' || !s.autoDeposit).map((l) => (
              <NumberField
                key={l.id}
                required={l.required}
                label={l.label}
                hint={s.student && l.id === 'fees' ? 'Other fees you still have to pay. The study permit and biometrics are already included above.' : l.hint || undefined}
                value={s.oneTime[l.id] ?? null}
                onChange={(v) => setRecord('oneTime', l.id, v)}
                badge={s.oneTime[l.id] !== undefined ? <OriginBadge origin="user" /> : l.required ? <Badge variant="missing">Required</Badge> : undefined}
              />
            ))}
          </div>
        </section>

        <YearProjection scenario={s} model={model} code={place?.province} patch={patch} />

        <section className="budget__res" tabIndex={0} aria-labelledby="res-h">
          <div className="budget__res-in">
            <h2 id="res-h" className="h3">
              Results
            </h2>
            <BudgetResults result={result} income={model.inputs.takeHomeMonthly} year={model.year} savings={s.savings} placeName={place?.name ?? null} />
            {model.study && <StudentMinimum data={studentData.data} place={place} calculation={model.study} after={result.savingsAfterArrival} />}
            <div className="budget__actions">
              <ShareBox scenario={s} />
              <Button variant="ghost" onClick={clearAll}>
                Clear all numbers
              </Button>
            </div>
            <Disclosure summary="How this is calculated" variant="rule">
              <ul className="budget__method">
                <li>Monthly spending = housing + everyday costs + other monthly costs and any study reserve.</li>
                <li>Monthly balance = take-home income − monthly spending.</li>
                <li>Savings after arrival = savings − one-time costs.</li>
                <li>Runway = savings after arrival ÷ the amount spending exceeds income each month (with no income: ÷ monthly spending).</li>
                <li>The baseline assumes immediate full pay. Step 4 uses each start month and your selected changes. Gross salaries are taxed separately where you live and work. Benefits and automatic inflation adjustments are excluded.</li>
              </ul>
            </Disclosure>
          </div>
        </section>

        <div className="budget__bench">
          {place && <HouseholdBenchmark place={place} scenario={s} rent={rent} />}
          <GrossBenchmark place={place} noc={s.noc} onNoc={(noc) => { patch({ noc }); updateUrl({ noc }, { replace: true }); }} rent={s.buying ? null : rent.value} />
        </div>
      </div>
    </div>
  );
}
