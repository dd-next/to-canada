import { studyReviewCurrent } from '../../lib/studyReview';
import { formatCAD, formatDate } from '../../lib/format';
import { provinceName } from '../../lib/places';
import { fundsDifference, type BiometricsChoice, type StudentInputs, type TuitionLevel } from '../../model/student';
import type { Place } from '../../types/contract';
import type { CostReference, StudentBudgetData } from '../../types/study-costs';
import { Select } from '../ui/Select';
import { NumberField } from './NumberField';
import { OriginBadge } from './Provenance';
import type { ScenarioModel } from './scenario';

type Calculation = NonNullable<ScenarioModel['study']>;
type Edit = (patch: Partial<StudentInputs>) => void;

export function OfficialLink({ source, children }: { source?: CostReference; children: string }) {
  return source ? <><a href={source.url}>{children}</a>{source.sourceUpdated && <> · Updated {formatDate(source.sourceUpdated)}</>}</> : null;
}

export function StudentArrival({ settings, edit, data, place, calculation, household }: {
  settings: StudentInputs; edit: Edit; data?: StudentBudgetData; place: Place | null; calculation: Calculation; household: number;
}) {
  const { tuition, permit, biometrics, people } = calculation;
  const regional = place ? provinceName(place.province) : null;
  const level = settings.level;
  const officialTuition = place && level !== 'other' ? data?.byProvince[place.province]?.[level] : null;
  return <div className="budget__sub study-budget">
    <h3 className="h3">Study application and first-year tuition</h3>
    <Select label="Program level for tuition" value={level} onChange={v => edit({ level: v as TuitionLevel })}
      options={[{ value: 'undergraduate', label: 'Undergraduate degree' }, { value: 'graduate', label: 'Graduate degree' },
        { value: 'other', label: 'Other program or college diploma' }]} />
    <NumberField label="First-year tuition" disabled={!place} value={tuition.amount}
      onChange={value => edit({ tuition: value === null || !place ? null : { province: place.province, placeId: place.id, level, value } })}
      badge={<OriginBadge origin={tuition.origin} />}
      hint={!place ? 'Choose a place before entering your school’s fee.' : officialTuition?.value != null
        ? `${regional} average for full-time international students in degree programs, ${data?.period}, current CAD. ${officialTuition.flags.includes('preliminary') ? 'Preliminary estimate. ' : ''}Enter your school’s actual fee for this place and program level.`
        : `No published provincial mean for this selection in ${regional}. Enter the first-year fee quoted by your school.`} />
    {tuition.origin === 'user' && <button type="button" className="linkbtn" onClick={() => edit({ tuition: null })}>Clear tuition override</button>}
    {data && <p className="field__hint"><OfficialLink source={data.sources.tuition}>Statistics Canada tuition table</OfficialLink></p>}
    <p>Study permit fee for one student applicant <strong>{formatCAD(permit.amount)}</strong> <OriginBadge origin="sourced" /></p>
    <label className="field"><span className="field__label label">People on this application, including the student</span>
      <input type="number" min="1" step="1" inputMode="numeric" value={settings.familySize ?? ''} placeholder={String(household)}
        onChange={event => {
          const raw = event.currentTarget.value;
          const value = Number(raw);
          if (!raw || (Number.isSafeInteger(value) && value >= 1)) edit({ familySize: raw ? value : null });
        }} />
      <span className="field__hint">Leave empty to use the household size ({household}). Include accompanying family members for the living-expense minimum.</span>
    </label>
    <Select label="Biometrics for this application" value={settings.biometrics} onChange={v => edit({ biometrics: v as BiometricsChoice })}
      options={[{ value: 'unknown', label: 'I need to check' }, { value: 'none', label: 'No new biometrics fee applies' },
        { value: 'individual', label: 'One person needs biometrics' },
        { value: 'family', label: 'Two or more eligible family members applying together' }]} />
    <p>{settings.biometrics === 'family' && people < 2 ? 'Enter the accompanying family members to use the family cap.'
      : biometrics.amount === null ? 'Check whether new biometrics are required to complete the arrival total.'
      : <>Biometrics {settings.biometrics === 'family' ? 'family maximum' : 'fee'} <strong>{formatCAD(biometrics.amount)}</strong> <OriginBadge origin={biometrics.origin} /></>}</p>
    {data && !studyReviewCurrent(data.sources.fees) && <p role="status">The IRCC fee schedule needs review. Check the current fees directly.</p>}
    {data && <p className="field__hint"><OfficialLink source={data.sources.fees}>IRCC fee list</OfficialLink> · <a href={data.sources.biometrics.url}>Who needs biometrics</a></p>}
  </div>;
}

export function StudentRecurring({ settings, edit, calculation }: { settings: StudentInputs; edit: Edit; calculation: Calculation }) {
  const reserve = calculation.recurring.find(l => l.id === 'study_reserve');
  return <div className="budget__sub study-budget">
    <h3 className="h3">Monthly study costs</h3>
    <label><input type="checkbox" checked={settings.reserve} onChange={e => edit({ reserve: e.target.checked })} /> Save for next year’s tuition</label>
    {reserve && <p><strong>{formatCAD(reserve.amount, 2)}/month</strong> <OriginBadge origin="estimate" /> First-year tuition divided by 12. Next year’s fee may change.</p>}
    <NumberField label="Textbooks and supplies per month" value={settings.books} onChange={books => edit({ books })} badge={<OriginBadge origin="user" />} />
    <p className="field__hint">Enter any student health insurance premium in the Insurance line below.</p>
  </div>;
}

export function StudentMinimum({ data, place, calculation, after }: {
  data?: StudentBudgetData; place: Place | null; calculation: Calculation; after: number | null;
}) {
  const difference = fundsDifference(after, calculation.minimum);
  return <section className="budget__sub study-budget" aria-labelledby="ircc-living-minimum">
    <h3 className="h3" id="ircc-living-minimum">IRCC minimum for a study permit application</h3>
    {!place ? <p>Choose a place to see the applicable financial guidance.</p> : place.province === 'QC'
      ? <p>Quebec sets its own financial requirements. {data && <a href={data.sources.quebec.url}>Check Quebec’s required financial capacity (MIFI)</a>}.</p>
      : data && !studyReviewCurrent(data.sources.funds) ? <p>The living-expense schedule needs review. <a href={data.sources.funds.url}>Check the current IRCC amounts</a>.</p>
      : <>
        <p>Outside Quebec, the annual living-expense amount for {calculation.people} {calculation.people === 1 ? 'person' : 'people'} is <strong>{formatCAD(calculation.minimum)}</strong>.
          {data && <> Applies to applications from {formatDate(data.effectiveFrom)}.</>} Tuition and transportation to and from Canada are additional.</p>
        {difference === null ? <p>Enter savings and complete the one-time costs to compare your remaining funds.</p>
          : <p>Savings after one-time costs are <strong>{formatCAD(after)}</strong>. {difference === 0 ? 'This equals the published living-expense amount.'
            : <>That is <strong>{formatCAD(Math.abs(difference))} {difference > 0 ? 'above' : 'below'}</strong> the published living-expense amount.</>}</p>}
        <p className="field__hint">This comparison uses only costs entered above and assumes no earnings from work in Canada. Include return travel and any additional family application fees. IRCC assesses the evidence you provide. {data && <OfficialLink source={data.sources.funds}>IRCC proof of financial support</OfficialLink>}</p>
      </>}
  </section>;
}
