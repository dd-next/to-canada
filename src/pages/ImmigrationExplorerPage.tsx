import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useScenario } from '../components/budget/scenario';
import { Employers, Nominees, ProvincialHistory } from '../components/immigration/ProgramResearch';
import { ScoreLab } from '../components/immigration/ScoreLab';
import { OccupationFinder } from '../components/jobs/OccupationFinder';
import { Button } from '../components/ui/Button';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import { useJSON, type Loadable } from '../data/useJSON';
import { formatCAD, formatDate } from '../lib/format';
import { usePageTitle } from '../lib/hooks';
import { CRS_RULES, EDUCATION } from '../model/crs';
import { BENCHMARKS } from '../model/crs-language';
import {
  reviewedOn, FUNDS, ROUTES, RURAL_TRANSITION, isRoute, outcome, pathways, proofOfFunds, readCandidate,
  sanitizeCandidate, simplifiedAnswers, simulate, writeCandidate, type Candidate, type RouteId,
} from '../model/immigrationExplorer';
import type { Occupation, ProgramRecord } from '../types/contract';
import '../styles/immigrationExplorer.css';

const UNKNOWN = { value: '', label: 'Not sure yet' };
const YES_NO = [UNKNOWN, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }];
const BENCHMARK_OPTIONS = [UNKNOWN, ...BENCHMARKS.map(b => ({ value: String(b), label: b === 0 ? 'No test or below 4' : b === 10 ? '10+' : String(b) }))];
const ROUTE_OPTIONS = Object.entries(ROUTES).map(([value, label]) => ({ value, label }));
const verdict = { aligned: 'Listed checks met', unknown: 'More details needed', gap: 'Review a gap' };
const years = (max: number) => [UNKNOWN, ...Array.from({ length: max + 1 }, (_, i) => ({
  value: String(i), label: !i ? 'Less than one year' : i === max ? i + '+ years' : i === 1 ? '1 year' : i + ' years',
}))];

type Update = (patch: Partial<Candidate>) => void;
interface FormProps { c: Candidate; update: Update }

function Profile({ c, update, occupations }: FormProps & { occupations: Loadable<Occupation[]> }) {
  const yesNo = (field: 'partner' | 'continuous' | 'recent' | 'tradeYears' | 'tradeDocument' | 'related' | 'recommendation', label: string) =>
    <Select label={label} options={YES_NO} value={c[field] === null ? '' : c[field] ? 'yes' : 'no'}
      onChange={v => update({ [field]: v ? v === 'yes' : null })} />;
  const numeric = (field: 'english' | 'french' | 'canadianYears' | 'foreignYears' | 'age') =>
    (v: string) => update({ [field]: v === '' ? null : Number(v) });
  const finderProps = { occupations: occupations.data, loading: occupations.loading, error: occupations.error };
  const designated = c.offer && c.offer !== 'none' && c.offer !== 'other';
  return <div className="iex-stack">
    <h2 className="h2">Candidate profile</h2>
    <p className="iex-note">Use the lowest level across all four abilities in each language and a Canadian credential or assessed equivalent. Verify duties against the NOC.</p>
    <div className="iex-pair">
      <Select label="Age" options={[UNKNOWN, ...Array.from({ length: 84 }, (_, i) => ({
        value: String(i + 17), label: i === 0 ? '17 or younger' : String(i + 17),
      }))]} value={String(c.age ?? '')} onChange={numeric('age')} />
      <Select label="Assessed education" options={[UNKNOWN, ...EDUCATION]} value={c.education ?? ''}
        onChange={v => update({ education: EDUCATION.find(e => e.value === v)?.value ?? null })} />
      <Select label="English · CLB" options={BENCHMARK_OPTIONS} value={String(c.english ?? '')} onChange={numeric('english')} />
      <Select label="French · NCLC" options={BENCHMARK_OPTIONS} value={String(c.french ?? '')} onChange={numeric('french')} />
      <Select label="Skilled work in Canada" options={years(5)} value={String(c.canadianYears ?? '')} onChange={numeric('canadianYears')} />
      <Select label="Skilled work abroad" options={years(3)} value={String(c.foreignYears ?? '')} onChange={numeric('foreignYears')} />
    </div>
    <p className="iex-note">For CRS, count qualifying paid work in TEER 0–3 in the past ten years. Check the separate program windows below.</p>
    <OccupationFinder {...finderProps} label="Primary occupation" selectedNoc={c.noc} onChange={noc => update({ noc, continuous: null, tradeYears: null, tradeDocument: null })}
      hint={c.noc ? 'NOC ' + c.noc + ' · TEER ' + c.noc[1] : 'Use the occupation you intend to claim for work experience.'} />
    {yesNo('partner', 'Accompanying spouse or partner who is not a Canadian citizen or permanent resident?')}
    <Select label="Job offer" value={c.offer ?? ''} options={[UNKNOWN,
      { value: 'none', label: 'No offer' }, { value: 'other', label: 'Other offer or designation unknown' },
      { value: 'rural-program', label: 'Rural program (2027) · designated employer' },
      { value: 'rcip', label: 'Rural pilot (RCIP) · designated employer' },
      ...['aip', 'fcip'].map(value => ({ value, label: 'Valid offer from a designated ' + value.toUpperCase() + ' employer' })),
    ]} onChange={v => update({ offer: v as Candidate['offer'], offerNoc: null, recommendation: null, authorizedJob: false, related: null, tradeDocument: null })} />
    {c.offer && c.offer !== 'none' && <OccupationFinder {...finderProps} label="Occupation on the offer" selectedNoc={c.offerNoc}
      onChange={offerNoc => update({ offerNoc, recommendation: null, related: null })} hint="Pay and education rules can depend on the offered position." />}
    {c.offer === 'rural-program' && <p className="iex-note">IRCC lists January 1, 2027 as the opening date. Confirm the employer’s designation and the community’s intake for the permanent program.</p>}
    {c.offer === 'rcip' && yesNo('recommendation', 'Unexpired pilot recommendation dated December 31, 2026 or earlier?')}
    {c.offer === 'rural-program' && yesNo('recommendation', 'Valid recommendation certificate for the permanent rural program?')}
    {designated && yesNo('related', 'One year of related work in the past ' + (c.offer === 'aip' ? 'five' : 'three') + ' years or an eligible graduate exemption?')}
    <details className="iex-details"><summary>Confirm Express Entry work requirements</summary>
      <div className="iex-stack">
        {yesNo('continuous', 'One continuous paid year in the primary occupation within ten years?')}
        {c.canadianYears !== 0 && yesNo('recent', 'One year of authorized skilled Canadian work within three years?')}
        {yesNo('tradeYears', 'Two qualifying years in the same skilled trade within five years?')}
        {yesNo('tradeDocument', c.offer === 'none' ? 'Canadian trade certificate of qualification?' : 'Valid full-time trade offer for at least a year or Canadian trade certificate of qualification?')}
      </div>
    </details>
  </div>;
}

function Matches({ c, update }: FormProps) {
  const order = { aligned: 0, unknown: 1, gap: 2 };
  const rows = pathways(c).sort((a, b) => order[outcome(a)] - order[outcome(b)]);
  return <section className="iex-stack" aria-labelledby="iex-checks">
    <h2 className="h2" id="iex-checks">Pathways to check</h2>
    <p className="iex-note">Open a row for the checks behind it. Verify official tests, duties, exceptions, admissibility and intended destination. Express Entry applicants must plan to settle outside Québec.</p>
    <p className="iex-note">January 1, 2027 marks the switch to the <a href={RURAL_TRANSITION} target="_blank" rel="noreferrer">permanent rural program</a>. With a pilot recommendation dated December 31, 2026 or earlier, apply under the pilot before it expires. Otherwise check the new program.</p>
    <div className="iex-pathways">
      {rows.map(p => <details key={p.id} className="iex-pathway">
        <summary><span>{ROUTES[p.id]}</span><strong className={'iex-' + outcome(p)}>{verdict[outcome(p)]}</strong></summary>
        <div className="iex-stack">
          <ul className="iex-criteria">{p.criteria.map(rule => <li key={rule.rule}>
            <span><strong>{rule.met === null ? 'Verify' : rule.met ? 'Met' : 'Gap'}</strong> · {rule.rule}</span>
            <a href={rule.source} target="_blank" rel="noreferrer">IRCC · {formatDate(reviewedOn(p.id))}</a>
          </li>)}</ul>
          <p className="iex-note">{p.review} <a href={p.url} target="_blank" rel="noreferrer">Full rules</a> · {formatDate(reviewedOn(p.id))}</p>
          <Button size="sm" aria-pressed={c.chosen === p.id} onClick={() => update({ chosen: p.id })}>
            {c.chosen === p.id ? 'Selected for your plan' : 'Select this pathway'}</Button>
        </div>
      </details>)}
    </div>
    <Link className="link" to="/immigration/programs">Open the full program directory</Link>
  </section>;
}

function Funds({ c, update, selected }: FormProps & { selected: RouteId | null }) {
  const [budget] = useScenario();
  const [other, setOther] = useState<RouteId>('express-entry-fswp');
  const id = selected ?? other;
  const amount = proofOfFunds(id, c);
  const table = FUNDS[id];
  const express = id.startsWith('express-entry');
  return <div className="iex-pair">
    <div className="iex-stack">
      <Select label="Program for proof of funds" value={id} options={ROUTE_OPTIONS} onChange={v => {
        if (isRoute(v)) { setOther(v); if (selected) update({ chosen: v }); }
      }} />
      <p className="iex-note">{selected ? 'Changing this program changes your selected pathway.' :
        'This calculation is separate from your selection. Select a federal route to include its amount in the plan. Check PNP amounts with the province.'}</p>
      {!selected && <Button size="sm" onClick={() => update({ chosen: id })}>Select this program for my plan</Button>}
      <Select label="Family members for settlement funds" value={String(c.family ?? '')}
        options={[UNKNOWN, ...Array.from({ length: 100 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))]}
        onChange={v => update({ family: v ? Number(v) : null })} />
      <p className="iex-note">Count yourself, your spouse or common-law partner and all dependent children of either partner, even non-accompanying family members, citizens or permanent residents.</p>
      {id !== 'express-entry-cec' && (express ?
        <label className="iex-check"><input type="checkbox" checked={c.authorizedJob} disabled={!c.offer || c.offer === 'none'}
          onChange={e => update({ authorizedJob: e.target.checked })} />
          I am authorized to work in Canada and have a valid Express Entry offer. {(!c.offer || c.offer === 'none') && 'Enter an offer in your profile first.'}</label>
        : <label className="iex-check"><input type="checkbox" checked={c.workingPermit}
          onChange={e => update({ workingPermit: e.target.checked })} />I already work in Canada on a valid work permit.</label>)}
    </div>
    <div className="iex-panel iex-stack">
      <p className="label">Settlement funds · CAD</p>
      <p className="h2 num" role="status">{amount === null ? c.family === 1 && c.partner ? 'Include your partner' : 'Enter family size'
        : amount === 0 ? 'Exempt from proof' : formatCAD(amount)}</p>
      {amount === 0 && express && <p>IRCC still asks for a letter explaining the exemption.</p>}
      {amount !== null && amount > 0 && budget.savings !== null && <p>
        Your Budget savings of {formatCAD(budget.savings, 2)} are {formatCAD(Math.abs(budget.savings - amount), 2)} {budget.savings >= amount ? 'above' : 'below'} the threshold.
      </p>}
      <p className="iex-note">Confirm accessible, unborrowed funds and supporting documents. Budget savings may include ineligible amounts. Settlement funds are a threshold, not an immigration fee.</p>
      <p className="iex-note"><a href={table.url} target="_blank" rel="noreferrer">IRCC table</a> · Updated {formatDate(table.edition)} · Checked {formatDate(reviewedOn(id))}. Verify before applying.</p>
      {id === 'rcip' && <p className="iex-note">Applies to the pilot only. <a href={RURAL_TRANSITION} target="_blank" rel="noreferrer">Check the 2027 transition</a>.</p>}
      <a className="link" href="#save-profile">Go to save profile ↑</a>
    </div>
  </div>;
}

function Score({ c, update, raw, setRaw }: FormProps & { raw: string; setRaw: (v: string) => void }) {
  const invalid = raw !== '' && c.score === null;
  const score = c.score ?? simulate(c);
  return <>
    <div className="iex-pair">
      <label className="field"><span className="field__label">Your CRS score, if known</span>
        <input className="iex-input" inputMode="numeric" value={raw} aria-invalid={invalid} placeholder="0–1,270" onChange={e => {
          const v = e.target.value;
          setRaw(v);
          update({ score: /^\d{1,4}$/.test(v) && +v <= CRS_RULES.maximum ? +v : null });
        }} />
        {invalid && <span role="alert">Enter a whole number between 0 and 1,270.</span>}</label>
      <p className="iex-note">Use the <Link to="/immigration/express-entry">full CRS calculator</Link> to test changes with exact test results, partner scores, high-wage work, a nomination and other factors.</p>
    </div>
    {!raw && <>
      <label className="iex-check"><input type="checkbox" checked={c.estimate} onChange={e => update({ estimate: e.target.checked })} />
        Estimate from my candidate profile using the assumptions below</label>
      <p className="iex-note">The simulation assumes current tests, equal scores in each skill and the stronger language first. It gives no points for a partner’s credentials, a Canadian education bonus, high-wage work, an offer, a trade certificate, siblings or a nomination.</p>
      {c.estimate && score === null && <p role="status">Complete age, education, both languages, partner and both work fields. Enter at least one language at level 4 or higher.</p>}
    </>}
    {score !== null && !invalid && <ScoreLab score={score} answers={c.score === null ? simplifiedAnswers(c) : null} />}
  </>;
}

export default function ImmigrationExplorerPage() {
  usePageTitle('Immigration Explorer');
  const [budget] = useScenario();
  const occupations = useJSON<Occupation[]>('occupations.json');
  const programs = useJSON<ProgramRecord[]>('programs.json');
  const [c, setCandidate] = useState(() => readCandidate() ?? sanitizeCandidate({ noc: budget.noc }));
  const [status, setStatus] = useState('');
  const [raw, setRaw] = useState(String(c.score ?? ''));
  const invalidScore = raw !== '' && c.score === null;
  const [reset, setReset] = useState(0);
  const update: Update = patch => {
    setCandidate(current => sanitizeCandidate({ ...current, ...patch }));
    setStatus('Unsaved changes');
  };
  const selected = programs.data?.find(p => p.id === c.chosen);
  const route = isRoute(c.chosen) ? c.chosen : null;
  const choose = (id: string) => update({ chosen: id });
  return <div className="page iex">
    <SectionHeader level={1} kicker="Immigration" title="Immigration Explorer"
      dek="Compare your profile with published requirements, estimate settlement funds and put past invitations in context." />
    <nav className="iex-jump" aria-label="Explorer sections">
      <a href="#profile">Profile</a><a href="#funds">Proof of funds</a><a href="#scores">CRS scenarios</a>
      <a href="#nominees">Compare PNP</a><a href="#provincial">Provincial draws</a><a href="#employers">Employers</a>
    </nav>
    <p className="iex-note">These checks cover selected requirements. They cannot determine eligibility or predict permanent residence. Save your profile in this browser to keep it between visits.</p>
    <div className="iex-main" id="profile">
      <Profile c={c} update={update} occupations={occupations} />
      <Matches c={c} update={update} />
    </div>
    <section id="save-profile" className="iex-save" aria-label="Save candidate">
      <div className="iex-stack">
        <p><strong>Selected pathway</strong> · {route ? ROUTES[route] : selected?.name ?? (c.chosen ? 'Confirm this record in Programs' : 'No selection yet')}</p>
        {c.chosen && <button className="link" onClick={() => update({ chosen: null })}>Clear selection</button>}
        <p className="iex-note">A selection records your interest. Review outstanding requirements before taking action.</p>
      </div>
      <div className="iex-stack">
        {invalidScore && <a href="#scores">Correct your CRS score before saving</a>}
        <Button variant="primary" disabled={invalidScore} onClick={() => setStatus(writeCandidate(c) ? 'Saved in this browser' : 'Storage unavailable. Profile not saved.')}>Save for My Canada Plan</Button>
        <div className="iex-actions"><Link className="link" to="/plan">Open My Canada Plan</Link>
          <Button size="sm" variant="ghost" onClick={() => {
            setCandidate(sanitizeCandidate(null)); setRaw(''); setReset(n => n + 1);
            setStatus(writeCandidate(null) ? 'Profile cleared. Saved plans are separate.' : 'Unable to clear browser storage.');
          }}>Clear profile</Button>
        </div>
        <p role="status" className="iex-note">{status}</p>
      </div>
    </section>
    <section className="iex-section" id="funds">
      <h2 className="h2">Proof of funds</h2>
      <Funds key={reset} c={c} update={update} selected={route} />
    </section>
    <section className="iex-section" id="scores">
      <h2 className="h2">CRS scenarios and past rounds</h2>
      <Score key={reset} c={c} update={update} raw={raw} setRaw={setRaw} />
      <a className="link" href="#save-profile">Go to save profile ↑</a>
    </section>
    <section className="iex-section" id="nominees">
      <h2 className="h2">Compare Provincial Nominee Programs</h2>
      {programs.loading ? <p role="status">Loading programs…</p> : <Nominees programs={programs.data ?? []} candidate={c} choose={choose} />}
      <a className="link" href="#save-profile">Go to save profile ↑</a>
    </section>
    <section className="iex-section" id="provincial">
      <h2 className="h2">Provincial draws and priority occupations</h2>
      <ProvincialHistory noc={c.noc} occupations={occupations.data ?? []} />
    </section>
    <section className="iex-section" id="employers">
      <h2 className="h2">Designated employers</h2>
      <Employers programs={programs.data ?? []} />
      <a className="link" href="#profile">Back to your profile ↑</a>
    </section>
  </div>;
}
