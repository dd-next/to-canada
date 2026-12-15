import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildModel, sanitizeScenario, useScenario, type Scenario } from '../components/budget/scenario';
import { studentRates } from '../components/budget/studentRates';
import { Checklist } from '../components/plan/Checklist';
import { PlanBudget } from '../components/plan/PlanBudget';
import { PlanCareers } from '../components/plan/PlanCareers';
import { PlanRoutes } from '../components/plan/PlanRoutes';
import { SavedPlans } from '../components/plan/SavedPlans';
import { cleanPicks, pickHref, setPlanPicks, usePlanPicks } from '../components/plan/picks';
import { changeBook, usePlanBook } from '../components/plan/planStore';
import { serviceHref } from '../components/services/filter';
import { Button } from '../components/ui/Button';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import { useExplorer } from '../data/explorer';
import { useJSON } from '../data/useJSON';
import { formatDate } from '../lib/format';
import { usePageTitle } from '../lib/hooks';
import { useCompareTray, useFavourites } from '../lib/state';
import { readCandidate, writeCandidate } from '../model/immigrationExplorer';
import {
  asDraft, localServices, removePlan, savePlan, summarize, tasksFor, validDay, type Checklist as Progress, type Draft, type SavedPlan,
} from '../model/plan';
import type { Place } from '../types/contract';
import type { ServicesCatalogue } from '../types/services';
import type { StudentBudgetData } from '../types/study-costs';
import '../styles/plan.css';

function Services({ place, scenario }: { place: Place; scenario: Scenario }) {
  const feed = useJSON<ServicesCatalogue>('services/catalogue.json');
  const entries = useMemo(() => localServices(feed.data?.entries ?? [], place, scenario), [feed.data, place, scenario]);
  return <section className="plan-body">
    <h2 className="h2">Local services</h2>
    {feed.loading && <p role="status">Looking up services…</p>}
    {feed.error && <p role="alert">The catalogue could not be loaded.</p>}
    {feed.data && <>
      {entries.length ? <ul>{entries.map(e => <li key={e.id}>
        <Link className="link" to={serviceHref(e.id)}>{e.name}</Link> · {e.jurisdiction}
      </li>)}</ul> : <p>No local services matched this selection.</p>}
      <p className="plan-note">{feed.data.meta.attribution} Checked {formatDate(feed.data.meta.lastSuccessfulCheckAt)}.
        {feed.data.meta.status === 'failed' && ' Latest check failed.'} Confirm coverage and eligibility with the provider.</p>
    </>}
    <Link className="link" to="/services">All services →</Link>
  </section>;
}

const tools = [
  ['/find-my-city', 'Find My City'], ['/compare', 'Compare'], ['/budget', 'Budget'], ['/jobs/careers', 'Careers'],
  ['/family', 'Family'], ['/study', 'Study'], ['/immigration/explorer', 'Immigration'], ['/services', 'Services'],
];

export default function PlanPage() {
  usePageTitle('My Canada Plan');
  const core = useExplorer();
  const [s, setScenario] = useScenario();
  const { book: { draft, saved }, temporary } = usePlanBook();
  const active = saved.find(p => p.id === draft.active);
  const picks = usePlanPicks();
  const [candidate, setCandidate] = useState(readCandidate);
  const [message, setMessage] = useState('');
  const favourites = useFavourites();
  const tray = useCompareTray();
  const place = core.placeById.get(s.placeId ?? '');
  const study = useJSON<StudentBudgetData>(s.student ? 'study/student-budget.json' : null);
  const model = useMemo(() => buildModel(core, place ?? null, s, {
    studyRates: studentRates(study.data, place?.province, s.study.level),
  }), [core, place, s, study.data]);
  const tasks = tasksFor(s, candidate, draft);
  const done = tasks.filter(t => t.complete).length;
  const progress = Math.round(done / tasks.length * 100);
  const name = draft.name.trim() || place?.name || '';
  const options = useMemo(() => [...core.places].sort((a, b) => a.name.localeCompare(b.name, 'en'))
    .map(p => ({ label: p.name + ', ' + p.province, value: p.id })), [core.places]);
  const shortlist = new Set([...favourites.ids, ...tray.ids]);
  const invalid = !!draft.arrival && !validDay(draft.arrival);
  const disabled = !place || invalid || (s.student && study.loading);
  useEffect(() => {
    const read = () => setCandidate(readCandidate());
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, []);

  function edit(changes: Partial<Draft>) {
    setMessage('');
    changeBook(book => ({ ...book, draft: { ...book.draft, ...changes } }));
  }

  function checklist(changes: Partial<Progress>) {
    changeBook(book => ({
      draft: { ...book.draft, ...changes },
      saved: book.saved.map(p => p.id === book.draft.active && p.scenario.placeId === s.placeId ? { ...p, ...changes } : p),
    }));
  }

  function save(id?: string) {
    if (disabled) return;
    const { arrival, custom, deadlines, done } = draft;
    const plan: SavedPlan = {
      id: id ?? crypto.randomUUID(), name, arrival, custom, deadlines, done,
      savedAt: new Date().toISOString(), sourceDate: core.manifest.builtAt,
      scenario: sanitizeScenario(s), picks: cleanPicks(picks), candidate, totals: summarize(model),
    };
    changeBook(book => savePlan(book, plan));
    setMessage((id ? 'Updated ' : 'Saved ') + name + '.');
  }

  function load(p: SavedPlan) {
    setScenario(() => sanitizeScenario(p.scenario));
    setCandidate(p.candidate);
    const profileSaved = writeCandidate(p.candidate);
    const picksSaved = setPlanPicks(p.picks);
    changeBook(book => ({ ...book, draft: asDraft(p) }));
    setMessage('Loaded ' + p.name + '.' + (profileSaved && picksSaved ? '' : ' Some changes are available for this visit only.'));
    document.getElementById('plan-name')?.focus();
  }

  return <div className="page plan">
    <div className="plan-screen">
      <SectionHeader level={1} kicker="Personal relocation planner" title="My Canada Plan"
        dek="Bring your budget, career options and next steps together. Save a separate plan for each move you’re considering."
        actions={<Button disabled={disabled} onClick={() => window.print()}>Print / Save PDF</Button>} />
      <nav className="plan-links" aria-label="Planning tools">
        {tools.map(([path, label]) => <Link key={path} to={path}>{label}</Link>)}
      </nav>
      <section className="plan-editor" aria-label="Plan details">
        <div className="plan-fields">
          <Select label="Destination" value={place?.id ?? ''} onChange={id => {
            setScenario(prev => ({ ...prev, placeId: id || null }));
            setMessage('');
          }} options={[
            { label: 'Choose a city or town', value: '' },
            ...options.map(o => shortlist.has(o.value) ? { ...o, label: o.label + ' · shortlisted' } : o),
          ]} />
          <label className="field"><span className="label">Plan name</span>
            <input id="plan-name" value={draft.name} placeholder={place?.name ?? 'Your plan'} maxLength={80}
              onChange={e => edit({ name: e.target.value })} />
          </label>
          <label className="field"><span className="label">Target arrival date</span>
            <input type="date" min="1000-01-01" max="9999-12-31" value={draft.arrival}
              onChange={e => edit({ arrival: e.target.value })} />
          </label>
        </div>
        <div className="cluster">
          {active && <Button variant="primary" disabled={disabled} onClick={() => save(active.id)}>Update plan</Button>}
          <Button variant={active ? 'outline' : 'accent'} disabled={disabled} onClick={() => save()}>Save new plan</Button>
          {!!saved.length && <a className="link" href="#saved-plans">Saved plans ({saved.length}) ↓</a>}
          <span role="status">{message}</span>
        </div>
        {invalid && <p role="alert">Enter a valid calendar date.</p>}
        {temporary && <p className="plan-alert" role="alert">Browser storage unavailable. Changes may be lost when you reload this page.</p>}
        <p className="plan-note">Changing the destination also updates Budget. {active && <>Update replaces “{active.name}”. </>}
          A new plan copies the current checklist, budget, saved candidate, jobs and programs. These stay in this browser profile.
          To export, select Save as PDF in the print dialog. The report includes private amounts.</p>
      </section>
    </div>

    <article className="plan-report">
      <header className="plan-banner">
        <div>
          <p className="label">{place ? place.name + ', ' + place.province : 'Your move'} · {draft.arrival ? formatDate(draft.arrival) : 'Date open'}</p>
          <h2>{name || 'Choose a destination'}</h2>
          <p>{s.childCount === null ? s.household + (s.household === 1 ? ' person' : ' people') : <>
            {s.household - s.childCount} {s.household - s.childCount === 1 ? 'adult' : 'adults'} · {s.childCount} {s.childCount === 1 ? 'child' : 'children'}
          </>} · {s.buying ? 'Buying' : 'Renting'}{s.student && ' · Studying'}</p>
        </div>
        <div className="plan-progress">
          <p><strong>{progress}%</strong> · {done} of {tasks.length} tasks complete</p>
          <progress value={done} max={tasks.length} aria-label="Checklist progress" />
          <a href="#plan-checklist" className="plan-screen">Go to checklist ↓</a>
        </div>
      </header>
      {!place && <p className="plan-section">Start with <Link className="link" to="/find-my-city">Find My City</Link> or select a destination above.
        Add savings and pay in <Link className="link" to="/budget">Budget</Link> to see a first-year projection.</p>}
      {s.student && study.loading && <p role="status">Loading study costs…</p>}
      {s.student && study.error && <p role="alert">Some study costs could not be loaded. Review the missing amounts before using this report.</p>}
      {place && <PlanBudget place={place} scenario={s} model={model} />}

      <Checklist key={draft.active ?? 'draft'} tasks={tasks} draft={draft} update={checklist} />
      {place && <section className="plan-columns plan-section">
        <div className="plan-body">
          <h2 className="h2">Work in {place.name}</h2>
          <PlanCareers place={place} codes={[s.noc, s.secondNoc]} />
        </div>
        <div className="plan-body">
          <h2 className="h2">Immigration options</h2>
          <PlanRoutes place={place} candidate={candidate} />
        </div>
      </section>}

      <section className="plan-columns plan-section">
        <div className="plan-body">
          <h2 className="h2">Saved jobs and programs</h2>
          {picks.length ? <>
            <ul>{picks.map(pick => <li key={pick.kind + '-' + pick.id}>
              <Link className="link" to={pickHref(pick)}>{pick.label}</Link> · {pick.kind}
              {' '}<button className="link" aria-label={'Remove ' + pick.label}
                onClick={() => { if (!setPlanPicks(picks.filter(p => p !== pick))) setMessage('Change available for this visit only.'); }}>Remove</button>
            </li>)}</ul>
            <p className="plan-note">Saved labels can outlive a posting or intake. Confirm availability at the source.</p>
          </> : <p>Use Save to plan in <Link className="link" to="/jobs">Jobs</Link> or <Link className="link" to="/immigration/programs">Immigration programs</Link> to keep items here.</p>}
          {place && <>
            <h3 className="h3">More in {place.name}</h3>
            <p><Link className="link" to={'/place/' + place.id}>City profile</Link> · <Link className="link" to={'/family?place=' + place.id}>Family costs and benefits</Link> · <Link className="link" to={'/study/schools?place=' + place.id}>Study options</Link></p>
          </>}
        </div>
        {place && <Services place={place} scenario={s} />}
      </section>
    </article>
    <SavedPlans saved={saved} places={core.placeById} active={draft.active} load={load} remove={p => {
      changeBook(book => removePlan(book, p.id));
      setMessage('Deleted ' + p.name + '.');
    }} />
  </div>;
}
