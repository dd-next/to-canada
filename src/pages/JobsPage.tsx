import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { SavePick } from '../components/plan/SavePick';
import { useExplorer } from '../data/explorer';
import { useCore } from '../data/core';
import { useJSON } from '../data/useJSON';
import { usePageTitle } from '../lib/hooks';
import { serializeParams, useUrlState } from '../lib/state';
import { formatCAD, formatDate, formatNumber } from '../lib/format';
import { Button, ButtonAnchor, ButtonLink } from '../components/ui/Button';
import { Disclosure } from '../components/ui/Disclosure';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import { useJobsTime } from '../components/jobs/useJobsTime';
import { JobDescription } from '../components/jobs/JobDescription';
import { isListed, jobSearch, JOBS_INDEX, possibleRepeats } from '../components/jobs/search';
import { OccupationFinder } from '../components/jobs/OccupationFinder';
import { occupationForJobFilters, occupationProfilePath, PROFILE_LINK_TEXT } from '../lib/occupationLinks';
import type { Occupation } from '../types/contract';
import type { DirectoryPosting, JobsSnapshot } from '../types/jobs';
import { LicensingLookup } from '../components/occupation/LicensingLookup';
import type { RegulationTable } from '../types/regulation';
import { badgeText, postingProvinces, recordAppliesToRole, recordsFor, regulationTarget } from '../lib/regulation';
import type { ProvinceCode } from '../types/contract';
import '../styles/jobs.css';

const PAGE_SIZE = 20;

function SourceRefresh({ sources }: Pick<JobsSnapshot, 'sources'>) {
  const all = Object.values(sources);
  const unavailable = all.filter(source => !source.available);
  if (!unavailable.length) return null;

  const widespread = unavailable.length >= all.length / 2;
  return <p role="status" className={widespread ? 'jobs__notice' : undefined}>
    {widespread && <strong>Refresh failed for {unavailable.length} of {all.length} sources. </strong>}
    We couldn’t refresh {new Intl.ListFormat('en-CA').format(unavailable.map(s => s.name))}.
    {' '}Results may be incomplete. Listings expire after seven days without verification.
  </p>;
}

function SourceCoverage({ snapshot, now }: { snapshot: JobsSnapshot; now: number }) {
  const counts = new Map<string, { total: number; retained: number }>();
  for (const job of snapshot.postings) {
    if (!isListed(job, now)) continue;
    for (const id of job.collections) {
      const row = counts.get(id) ?? { total: 0, retained: 0 };
      row.total++;
      if (job.retrievedAt !== snapshot.checkedAt) row.retained++;
      counts.set(id, row);
    }
  }
  return <>
    <p>Counts cover all listings before filters. A posting can appear in several sources.
      Carried-over postings expire seven days after verification or sooner if the employer sets a deadline.</p>
    <table className="data-table jobs__coverage">
      <thead><tr><th scope="col">Source and last read</th><th scope="col" className="n">Listed</th><th scope="col" className="n">Carried over</th></tr></thead>
      <tbody>{Object.entries(snapshot.sources).map(([id, source]) =>
        <tr key={id}>
          <th scope="row"><a className="link" href={source.url}>{source.name}</a>
            <small>{source.lastReadAt ? formatDate(source.lastReadAt) : 'No successful check'}{!source.available && ' · Refresh unavailable'}</small>
          </th>
          <td className="n">{counts.get(id)?.total ?? 0}</td><td className="n">{counts.get(id)?.retained ?? 0}</td>
        </tr>)}</tbody>
    </table>
  </>;
}

function JobResults({ snapshot, now }: { snapshot: JobsSnapshot; now: number }) {
  const { places } = useExplorer();
  const [params, update] = useUrlState();
  const heading = useRef<HTMLHeadingElement>(null);
  const query = params.get('q') ?? '';
  const area = params.get('area') ?? '';
  const collection = params.get('collection') ?? '';
  const mode = params.get('mode') ?? '';
  const field = params.get('field') ?? '';
  const titleOnly = params.get('titleOnly') === '1';
  const international = params.get('international') === '1';
  const pay = params.get('pay') === '1';
  const filtering = Boolean(pay || query || area || collection || mode || field || international || titleOnly);
  const curated = occupationForJobFilters({ field, collection });
  const regulation = useJSON<RegulationTable>('regulation.json');
  const areaProvince = area ? places.find((p) => p.id === area)?.province ?? null : null;

  const sorted = useMemo(() => [...snapshot.postings].sort((a, b) =>
    (b.postedDate ?? '').localeCompare(a.postedDate ?? '') || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
  ), [snapshot]);

  const results = useMemo(() => {
    const matches = jobSearch(query, titleOnly);
    return sorted.filter((job) => {
      if (!isListed(job, now, area)) return false;
      if (collection && !job.collections.includes(collection)) return false;
      if (mode && job.workplace !== mode) return false;
      if (field && !job.fields?.includes(field)) return false;
      if (pay && !job.payCAD?.length) return false;
      if (international && !job.international) return false;
      return matches(job);
    });
  }, [sorted, query, titleOnly, area, collection, mode, field, international, pay, now]);

  const repeats = possibleRepeats(results);
  const retained = results.filter((job) => job.retrievedAt !== snapshot.checkedAt).length;
  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const requested = Number(params.get('page'));
  const page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(requested, pages)) : 1;
  const change = (key: string, value: string) => update({ [key]: value || null, page: null }, { replace: key === 'q' });
  const clear = () => update({ q: null, titleOnly: null, area: null, collection: null, mode: null, field: null, international: null, pay: null, page: null });
  const go = (number: number) => {
    update({ page: number === 1 ? null : number });
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  };

  return <>
    <section className="jobs__filters" aria-label="Filter jobs">
      {snapshot.fields && Object.keys(snapshot.fields).length > 0 && <fieldset className="jobs__fields">
        <legend className="field__label label">Field of work</legend>
        <div className="jobs__choices">
          {Object.entries({ '': 'All fields', ...snapshot.fields }).map(([id, label]) =>
            <button type="button" key={id} aria-pressed={field === id} onClick={() => change('field', id)}>{label}</button>)}
        </div>
      </fieldset>}
      <div className="field jobs__search">
        <label className="field__label label" htmlFor="job-search">Search jobs</label>
        <input id="job-search" type="search" placeholder={titleOnly ? 'Job title phrase' : 'Role, employer or location'} value={query} onChange={(e) => change('q', e.target.value)} />
      </div>
      <Select label="City area" value={area} onChange={(value) => change('area', value)}
        options={[{ value: '', label: 'Across Canada' }, ...places.map((p) => ({ value: p.id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label))]} />
      <Select label="Work arrangement" value={mode} onChange={(value) => change('mode', value)}
        options={[{ value: '', label: 'All arrangements' }, ...['Remote', 'Hybrid', 'On-site'].map((v) => ({ value: v, label: v }))]} />
      <Select label="Source" value={collection} onChange={(value) => change('collection', value)}
        options={[{ value: '', label: 'All sources' }, ...Object.entries(snapshot.sources).map(([id, source]) => ({ value: id, label: source.name }))]} />
      <label className="jobs__overseas">
        <input type="checkbox" checked={titleOnly} onChange={(e) => change('titleOnly', e.target.checked ? '1' : '')} />
        Match the phrase in job titles only
      </label>
      <label className="jobs__overseas">
        <input type="checkbox" checked={pay} onChange={(e) => change('pay', e.target.checked ? '1' : '')} />
        Show only postings with pay in CAD
      </label>
      {snapshot.internationalSearch && <label className="jobs__overseas">
        <input type="checkbox" checked={international} onChange={(e) => change('international', e.target.checked ? '1' : '')} />
        Open to applicants outside Canada
      </label>}
    </section>
    <LicensingLookup province={areaProvince} placeId={area} noc={curated?.noc} />
    {curated && <p className="jobs__occupation">
      <Link className="link" to={occupationProfilePath(curated.noc, area || null)}>{PROFILE_LINK_TEXT} →</Link>
      <span> {curated.title} (NOC {curated.noc})</span>
      {areaProvince && <RegulationBadges table={regulation.data} target={{ noc: curated.noc }} provinces={[areaProvince]} placeId={area} title={null} />}
    </p>}
    <div className="jobs__summary">
      <h2 ref={heading} tabIndex={-1} aria-live="polite">{formatNumber(results.length)} {results.length === 1 ? 'posting' : 'postings'}
        {retained > 0 && ` · ${retained} carried over from earlier checks`}</h2>
      {filtering && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
    </div>
    {repeats.total > 0 && <p className="jobs__location">
      {repeats.total} possible {repeats.total === 1 ? 'repeat' : 'repeats'} included. The employer, title, location and description match, but application links differ.
    </p>}
    {results.length === 0 && <EmptyState title="No matching openings">
      {international ? <p>No posting in this selection currently confirms overseas applications. You can also{' '}
        <a className="link" href="https://www.jobbank.gc.ca/findajob/foreign-candidates">search Job Bank for employers recruiting outside Canada</a>.</p>
        : <p>{filtering ? 'Try another role, a nearby city or a broader source.' : 'Check back after the next employer-board refresh.'}</p>}
    </EmptyState>}
    <ul className="jobs__list">
      {results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((job) =>
        <JobRow key={job.id} job={job} repeated={repeats.includes(job)}
          snapshot={snapshot} params={params} regulation={regulation.data} />)}
    </ul>
    {pages > 1 && <nav className="jobs__pagination" aria-label="Job result pages">
      <Button disabled={page <= 1} onClick={() => go(page - 1)}>Previous</Button>
      <span>Page {page} of {pages}</span>
      <Button disabled={page >= pages} onClick={() => go(page + 1)}>Next</Button>
    </nav>}
  </>;
}

function JobPay({ job }: { job: DirectoryPosting }) {
  return <>{job.payCAD?.map(({ min, max, period, tier }, i) => {
    const decimals = period === 'hour' || !Number.isInteger(min) || !Number.isInteger(max) ? 2 : 0;
    return <p key={i} className="jobs__location">
      <strong>CAD {formatCAD(min, decimals)}{max !== min && `–${formatCAD(max, decimals)}`} per {period}</strong>
      {tier && ` · ${tier}`}
    </p>;
  })}</>;
}

function HiringConditions({ job }: { job: DirectoryPosting }) {
  return job.international && <div className="jobs__evidence">
    <Disclosure variant="plain" summary="Open to applicants outside Canada">
      <blockquote>{job.international.quote}</blockquote>
      <p>Confirm eligibility with the employer. An invitation to apply does not guarantee sponsorship, a positive LMIA or a work permit.</p>
      <a className="link" href={job.international.url}>Read the hiring conditions</a>
    </Disclosure>
  </div>;
}

function JobSources({ job, snapshot }: { job: DirectoryPosting; snapshot: JobsSnapshot }) {
  return <p className="jobs__origin">{job.collections.map((id, index) =>
    <span key={id}>{index > 0 && ' · '}<a href={snapshot.sources[id].url}>{snapshot.sources[id].name}</a></span>)}</p>;
}

function OriginalPosting({ job, snapshot }: { job: DirectoryPosting; snapshot: JobsSnapshot }) {
  return <div className="jobs__action">
    <SavePick kind="job" id={job.id} label={job.title + " · " + job.employer + " · " + job.location} />
    <ButtonAnchor href={job.url} size="sm" aria-label={`View original posting for ${job.title} at ${job.employer}`}>View original posting</ButtonAnchor>
    {job.postedDate && <span>Published {formatDate(job.postedDate)}</span>}
    {job.validThrough && <span>Listed until <time dateTime={job.validThrough}>{new Date(job.validThrough).toLocaleString('en-CA', {
      dateStyle: 'medium', timeStyle: 'long',
    })}</time></span>}
    <span>Last verified {formatDate(job.retrievedAt)}{job.retrievedAt !== snapshot.checkedAt && ' · Recheck availability'}</span>
  </div>;
}

function RegulationBadges({ table, target, provinces, placeId, title }: { table?: RegulationTable; target: { noc: string; variant?: string } | null; provinces: ProvinceCode[]; placeId?: string | null; title: string | null }) {
  if (!table || !target) return null;
  const records = recordsFor(table, target.noc, target.variant);
  const badges = provinces.flatMap((province) => {
    const record = records.find((r) => r.jurisdiction === province);
    const text = record && recordAppliesToRole(record, title) ? badgeText(table, record) : null;
    return record && text ? [{ province, text }] : [];
  });
  if (badges.length === 0) return null;
  return <span className="jobs__reg">{badges.map(({ province, text }) =>
    <Link key={province} className="jobs__reg-badge" to={`${occupationProfilePath(target.noc, provinces.length === 1 ? placeId : null)}#licensing`}
      title={`Official requirement for ${province}; open the occupation page for the regulator and the route for people trained abroad`}>{text}</Link>)}</span>;
}

function JobRow({ job, snapshot, params, regulation, repeated }: { job: DirectoryPosting; repeated: boolean; snapshot: JobsSnapshot; params: URLSearchParams; regulation?: RegulationTable }) {
  const { placeById } = useCore();
  const [reading, setReading] = useState(false);
  const target = regulationTarget(job);
  const provinces = target ? postingProvinces(job, placeById) : [];
  const detail = new URLSearchParams(params);
  detail.set('job', job.id);
  return <li className="jobs__row">
    <div>
      <p className="jobs__employer">{job.employer}{repeated && ' · Possible repeat'}</p>
      <h3><Link id={`job-${job.id}`} to={{ pathname: '/jobs', search: serializeParams(detail) }}>{job.title}</Link></h3>
      <p className="jobs__location">{job.location}{job.workplace && <span> · {job.workplace}</span>}</p>
      <JobPay job={job} />
      <RegulationBadges table={regulation} target={target} provinces={provinces} placeId={provinces.length === 1 ? job.placeIds.find((id) => placeById.get(id)?.province === provinces[0]) : null} title={job.title} />
      <Disclosure className="jobs__read" variant="plain" summary={reading ? 'Hide description' : 'Read description'}
        open={reading} onOpenChange={setReading}>
        {reading && <JobDescription job={job} />}
      </Disclosure>
      <HiringConditions job={job} />
      <JobSources job={job} snapshot={snapshot} />
    </div>
    <OriginalPosting job={job} snapshot={snapshot} />
  </li>;
}

export default function JobsPage() {
  const feed = useJSON<JobsSnapshot>(JOBS_INDEX);
  const occupations = useJSON<Occupation[]>('occupations.json');
  const [params] = useUrlState();
  const { placeById } = useExplorer();
  const areaParam = params.get('area');
  const placeFilter = areaParam && placeById.has(areaParam) ? areaParam : null;
  const now = useJobsTime(feed.data);
  const daysSinceCheck = feed.data ? Math.floor((now - Date.parse(feed.data.checkedAt)) / 86_400_000) : 0;
  const selected = params.get('job');
  const job = selected ? feed.data?.postings.find(item => item.id === selected && isListed(item, now)) : null;
  usePageTitle(job ? `${job.title} — ${job.employer}` : selected && feed.data ? 'Job no longer listed' : 'Jobs');
  const reader = useRef<HTMLDivElement>(null);
  const lastSelected = useRef<string | null>(null);
  useEffect(() => {
    if (!feed.data) return;
    if (selected) {
      lastSelected.current = selected;
      reader.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } else if (lastSelected.current) {
      document.getElementById(`job-${lastSelected.current}`)?.focus();
      lastSelected.current = null;
    }
  }, [selected, feed.data]);
  if (selected && feed.data) {
    const back = new URLSearchParams(params);
    back.delete('job');
    return <div className="page jobs jobs__detail" ref={reader} tabIndex={-1}>
      <Link className="link" to={{ pathname: '/jobs', search: serializeParams(back) }}>← Back to results</Link>
      {job ? <article>
        <SectionHeader level={1} kicker={job.employer} title={job.title}
          dek={[job.location, job.workplace].filter(Boolean).join(' · ')} />
        <JobPay job={job} />
        <JobDescription key={job.id} job={job} />
        {(() => {
          const curated = occupationForJobFilters({ field: job.fields?.length === 1 ? job.fields[0] : null });
          return curated && <p className="jobs__occupation">
            <Link className="link" to={occupationProfilePath(curated.noc)}>{PROFILE_LINK_TEXT} →</Link>
            <span> {curated.title} (NOC {curated.noc})</span>
          </p>;
        })()}
        <HiringConditions job={job} />
        <JobSources job={job} snapshot={feed.data} />
        <OriginalPosting job={job} snapshot={feed.data} />
      </article> : <EmptyState title="This opening is no longer listed"><p>Return to the results to find current openings.</p></EmptyState>}
    </div>;
  }
  return <div className="page jobs">
    <SectionHeader level={1} title="Jobs in Canada"
      actions={<ButtonLink to={placeFilter ? '/jobs/careers?place=' + placeFilter : '/jobs/careers'} iconRight="arrowRight">Career Explorer</ButtonLink>}
      dek="Search postings from selected Canadian job boards and employer sites. Confirm availability and apply through the original posting." />
    <section className="jobs__explore" aria-label="Explore an occupation">
      <OccupationFinder occupations={occupations.data} loading={occupations.loading} error={occupations.error} placeId={placeFilter} />
    </section>
    {feed.loading && <p className="app-status" role="status">Loading openings…</p>}
    {feed.error && <EmptyState title="The jobs directory could not be loaded"><p>Reload this page to try again.</p></EmptyState>}
    {feed.data && <>
      <div className="jobs__provenance">
        <p>Employer boards checked <time dateTime={feed.data.checkedAt}>{formatDate(feed.data.checkedAt)}</time></p>
        <SourceRefresh sources={feed.data.sources} />
        {feed.data.failedBoards.length > 0 && <p role="status">
          {feed.data.failedBoards.length} employer {feed.data.failedBoards.length === 1 ? 'board was' : 'boards were'} unavailable during this refresh. Retained listings show their last verification date.
        </p>}
        <Disclosure variant="plain" summary="Sources and coverage">
          <SourceCoverage snapshot={feed.data} now={now} />
          <p>A posting can cover multiple positions or locations. City filters use recognized place names. Additional census municipalities require an exact place and province in the posting location. “Across Canada” also includes postings without a city match.</p>
          <p>For historical monthly counts and downloadable records, see the <a className="link" href="https://open.canada.ca/data/en/dataset/ea639e28-c0fc-48bf-b5dd-b8899bd43072">official Job Bank postings archive</a>. Its records are separate from these search results.</p>
          <p>The pay filter uses structured pay amounts published in Canadian dollars by selected employers. Other postings may list pay in their descriptions. We remove carried-over listings after seven days without verification during refreshes.</p>
          {feed.data.internationalSearch && <p>The outside-Canada filter includes postings that explicitly invite overseas applications or offer work-permit support. Open the hiring conditions on a listing to see the exact wording. Remote work and past LMIA decisions alone do not establish eligibility.</p>}
        </Disclosure>
      </div>
      {daysSinceCheck >= 2 && <p className="jobs__notice" role="status">
        This snapshot was last checked {daysSinceCheck} days ago. {daysSinceCheck >= 7
          ? 'All listings are hidden until the next successful refresh. Check the source links above.'
          : 'Check the employer’s page for current availability.'}
      </p>}
      <JobResults snapshot={feed.data} now={now} />
    </>}
  </div>;
}
