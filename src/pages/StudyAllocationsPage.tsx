import { Link } from 'react-router-dom';
import { ChartRenderer } from '../charts';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import { useCore } from '../data/core';
import { allocationChart, allocationInsightId, approximateIssued2025, latestPlan, noticeId, observations, plans,
  spaceChange, type Allocation, type AllocationArea } from '../data/permitAllocations';
import { usePageTitle } from '../lib/hooks';
import { formatDate, formatNumber } from '../lib/format';
import { PROVINCE_ORDER, provinceName } from '../lib/places';
import { useUrlState } from '../lib/state';
import '../styles/study.css';
import '../styles/allocations.css';

const areas: AllocationArea[] = ['CA', ...PROVINCE_ORDER];
const areaName = (area: AllocationArea) => area === 'CA' ? 'Canada' : provinceName(area);

function Citation({ id, label }: { id: string; label: string }) {
  const source = useCore().sourceById.get(id);
  if (!source) return <span>{label} · source unavailable</span>;
  return <span><a href={source.downloadUrl ?? source.url}>{label}</a>
    {' · '}{source.releaseDate ? formatDate(source.releaseDate) : 'undated'} · <Link to={'/sources#' + id}>Retrieved {formatDate(source.retrievedAt)}</Link></span>;
}

function Scope({ year }: { year: number }) {
  if (year === 2024) return <>
    <p>Most new college and undergraduate applications came under the cap on January 22. Primary and secondary students, master’s and doctoral students and certain in-Canada applicants were exempt.</p>
    <p>IRCC’s April table gives the final allocation after regional adjustments. Its national total is 552,095, one more than the sum of the published rows. The original federal ceiling was higher. The approval projections below apply only to the capped group.</p>
  </>;
  if (year === 2025) return <>
    <p>The cap expanded to master’s and doctoral students and most applicants in Canada. Qualifying exchange students gained an exemption. The national allocation included 120,068 graduate spaces and 430,094 other spaces.</p>
    <p>IRCC’s text says 316,267 expected permits for covered groups. The target table and sum of its regional rows both give 316,276, the figure used here.</p>
  </>;
  return <>
    <p>Most new undergraduate and college students need a provincial or territorial attestation letter (PAL/TAL).
      {' '}Master’s and doctoral degree students at public designated learning institutions (DLIs) are exempt from January 1, 2026.
      {' '}The exemption continues in 2027. Check the program and institution, especially at a private school.</p>
    {year === 2026
      ? <p>The national plan includes 49,000 public graduate students, 115,000 primary and secondary students and 64,000 other exempt applicants, plus 180,000 permits for applicants requiring a letter.</p>
      : <p>IRCC kept each jurisdiction’s allocation unchanged from 2026. The December 2026 notice gives no separate issuance targets for the covered groups.</p>}
  </>;
}

function Actuals() {
  return <section className="study-block" aria-labelledby="actuals-title">
    <h2 className="h2" id="actuals-title">What happened across Canada?</h2>
    <p className="study-note">IRCC reported that it issued about <strong>{formatNumber(approximateIssued2025)} study permits in 2025</strong>, including new arrivals and extensions, against a target of 437,000. The table below counts people at different stages. Each column has a different definition.</p>
    <table className="data-table study-field-table cap-table">
      <caption className="sr-only">National processing, arrivals and permit holders by period</caption>
      <thead><tr><th scope="col">Period</th><th scope="col">New applications processed, in persons</th><th scope="col">New student arrivals</th><th scope="col">Study permit holders at period end</th></tr></thead>
      <tbody>{observations.map(o => <tr key={o.period}>
        <th scope="row">{o.period}</th>
        <td data-label="New applications processed, in persons">{formatNumber(o.processed)}</td>
        <td data-label="New student arrivals">{o.arrivals === null ? 'Unavailable' : formatNumber(o.arrivals)}</td>
        <td data-label="Study permit holders at period end">{formatNumber(o.holders)}</td>
      </tr>)}</tbody>
    </table>
    <div className="study-guidance">
      <p><strong>Processing</strong> includes approvals, refusals and withdrawals of new applications, rounded to five. Cases may have been filed earlier. This series does not count submissions received during the cap year.</p>
      <p><strong>Arrivals</strong> count people issued study permits, excluding extensions and asylum claimants. The annual table starts in 2024.</p>
      <p><strong>Holders</strong> count people with a study permit at the end of December, or September for partial 2026. IRCC excludes asylum claimants, protected persons and related groups and includes dual study and work permit holders here. Compare complete periods separately from partial years.</p>
    </div>
    <ul className="cap-sources">
      <li><Citation id="ircc-permits-issued-2025" label="IRCC issuance briefing" /></li>
      <li><Citation id="ircc-study-processed" label="IRCC processing totals (XLSX)" /></li>
      <li><Citation id="ircc-student-arrivals" label="IRCC arrivals and holders" /></li>
    </ul>
    <Link to={'/insights/' + allocationInsightId}>Read the study on access after the cap</Link>
  </section>;
}

function Attestation() {
  return <section className="study-block" id="attestation" aria-labelledby="attestation-title">
    <h2 className="h2" id="attestation-title">Getting a PAL or TAL</h2>
    <p className="study-note">Check current requirements with IRCC before applying. These steps reflect the 2026 guidance. For 2027, confirm the new letter dates directly with your school.</p>
    <div className="study-policies">
      <section><h3 className="h3">Ask the school</h3>
        <p>Contact your DLI for a letter from the province or territory where you plan to study. Submit a valid letter for each applicant with the study permit application, or attach proof of an exemption.</p>
        <p>British Columbia supplies letters to eligible institutions. In Manitoba, the institution provides the letter on the ministry’s behalf.</p>
        <p className="study-version"><Citation id="bc-study-attestation" label="British Columbia process" /></p>
        <p className="study-version"><Citation id="mb-study-attestation" label="Manitoba process" /></p>
      </section>
      <section><h3 className="h3">Check the cap year</h3>
        <p>A 2026 PAL/TAL normally expires on December 31, 2026, or earlier if indicated. It must be valid when you apply. A previous cap year’s letter cannot carry over.</p>
        <p>Changing schools or levels generally requires a new letter unless an exemption applies. Reapplying after approval or refusal generally requires a new PAL/TAL.</p>
      </section>
      <section><h3 className="h3">Review exemptions</h3>
        <p>Examples include primary and secondary students, eligible public graduate degrees from 2026, certain priority or vulnerable groups and extensions in Canada at the same DLI and level.</p>
        <p>In 2026, eligible exchange students paying no tuition to the Canadian DLI and identified Francophone Minority Communities Student Pilot applicants are also exempt. Check IRCC’s full list and proof requirements.</p>
      </section>
      <section><h3 className="h3">Studying in Quebec</h3>
        <p>Most students still need an attestation of issuance of a Quebec Acceptance Certificate (CAQ), even with a federal PAL/TAL exemption. Check the required wording, Quebec’s own exceptions and CAQ reuse rules with IRCC and your school.</p>
      </section>
    </div>
    <p className="study-note"><Citation id="ircc-study-policy-attestation" label="IRCC eligibility checker, exceptions and CAQ rules" /></p>
  </section>;
}

export default function StudyAllocationsPage() {
  const title = 'Provincial Study Permit Allocations';
  usePageTitle(title);
  const [params, update] = useUrlState();
  const plan = plans.find(p => String(p.year) === params.get('year')) ?? latestPlan;
  const previous = plans.find(p => p.year === plan.year - 1);
  const area = areas.find(code => code === params.get('province')) ?? 'CA';
  const current: Allocation = plan.regions[area];
  const { year } = plan;
  const name = areaName(area);
  const invalid = (params.has('province') && area !== params.get('province')) || (params.has('year') && String(year) !== params.get('year'));
  return <div className="page study cap-page">
    <SectionHeader level={1} title={title}
      dek="Compare the application spaces IRCC assigns to each province and territory. Provinces and territories distribute them among schools. A space lets an application enter processing and cannot predict approval." />
    <div className="study-actions">
      <a href="#attestation">Check PAL/TAL requirements</a>
      <Link to={'/insights/' + allocationInsightId}>How did access change after the cap?</Link>
      <Link to={'/study/schools' + (area === 'CA' ? '' : '?province=' + area)}>Find schools in {name}</Link>
    </div>
    <div className="study-filters">
      <Select label="Cap year" value={String(year)} onChange={value => update({ year: value })}
        options={plans.map(p => ({ value: String(p.year), label: String(p.year) }))} />
      <Select label="Province or territory" value={area} onChange={value => update({ province: value === 'CA' ? null : value })}
        options={areas.map(code => ({ value: code, label: areaName(code) }))} />
    </div>
    {invalid && <p role="status">That selection is unavailable. Showing {name} for {year}.</p>}
    <section aria-labelledby="cap-focus" aria-live="polite">
      <h2 className="h2" id="cap-focus">{name} · {year}</h2>
      <p className="study-note">{year === 2027 ? 'Announced for 2027' : formatDate(plan.start) + ' to ' + formatDate(plan.end)} · The cap applies to students required to submit a provincial or territorial attestation letter (PAL/TAL).</p>
      <dl className="study-kpis">
        <div><dt>Application spaces</dt><dd>{formatNumber(current.spaces)}</dd><small>{spaceChange(current.spaces, previous?.regions[area].spaces)}{previous && ' vs ' + previous.year}</small></div>
        <div><dt>{year === 2024 ? 'Projected approvals' : 'Permit target'}</dt><dd>{current.target == null ? 'Unavailable' : formatNumber(current.target)}</dd><small>Applicants covered by the cap in {name}</small></div>
        <div><dt>Federal application limit</dt><dd>{formatNumber(plan.maximum)}</dd><small>Canada · applications under the cap</small></div>
        <div><dt>Federal issuance target</dt><dd>{formatNumber(plan.issuance)}</dd>
          <small>Canada · all groups{plan.newArrivals != null && <> · {formatNumber(plan.newArrivals)} new arrivals and {formatNumber(plan.extensions)} extensions</>}</small></div>
      </dl>
      {current.graduate != null && <p className="study-note">{name} received {formatNumber(current.graduate)} graduate spaces and {formatNumber(current.other)} other spaces in 2025.</p>}
      <div className="study-guidance"><Scope year={year} /></div>
      <ul className="cap-sources">
        <li><Citation id={noticeId(year)} label={year + ' IRCC allocation table'} /></li>
        {year !== 2027 && <li><Citation id={'gazette-study-cap-' + year} label="Canada Gazette instructions" /></li>}
      </ul>
    </section>
    <section className="study-block" aria-labelledby="distribution">
      <h2 className="h2" id="distribution">Distribution in {year}</h2>
      <p className="study-note">Change compares published spaces with the previous cap year. Coverage changed in 2025 and 2026, so differences can reflect who needs a letter. Percent change is undefined when the prior allocation was zero.</p>
      <table className="data-table study-field-table cap-table">
        <caption className="sr-only">{year} application allocations and projections for capped groups</caption>
        <thead><tr><th scope="col">Jurisdiction</th><th scope="col">Application spaces</th>
          {previous && <th scope="col">Change from {previous.year}</th>}
          {current.target != null && <th scope="col">{year === 2024 ? 'Projected approvals' : 'Targeted permits'}</th>}</tr></thead>
        <tbody>{areas.map(code => {
          const row = plan.regions[code];
          return <tr key={code} className={code === area ? 'cap-selected' : undefined}>
            <th scope="row">{areaName(code)}</th>
            <td data-label="Application spaces">{formatNumber(row.spaces)}</td>
            {previous && <td data-label={'Change from ' + previous.year}>{spaceChange(row.spaces, previous.regions[code].spaces)}</td>}
            {row.target != null && <td data-label={year === 2024 ? 'Projected approvals' : 'Targeted permits'}>{formatNumber(row.target)}</td>}
          </tr>;
        })}</tbody>
      </table>
      {year >= 2025 && <p className="study-note">IRCC lists zero spaces for Nunavut. Its 2026 and 2027 notices cite the absence of designated post-secondary institutions. The 2025 and 2026 tables still show positive issuance targets, which remain separate from allocated spaces.</p>}
    </section>
    <ChartRenderer spec={allocationChart(area, name)} id="allocation-history" />
    <Actuals />
    <Attestation />
  </div>;
}
