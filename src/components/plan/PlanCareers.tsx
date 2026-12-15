import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { Occupation, Place } from '../../types/contract';
import type { JobsSnapshot } from '../../types/jobs';
import type { OutlookTable } from '../../types/outlooks';
import { useJSON } from '../../data/useJSON';
import { formatDate } from '../../lib/format';
import { fieldForNoc, occupationProfilePath } from '../../lib/occupationLinks';
import { lookupOutlook } from '../../lib/outlook';
import { isListed, jobSearch, JOBS_INDEX } from '../jobs/search';
import { useJobsTime } from '../jobs/useJobsTime';
import { pickDirectoryLink } from '../occupation/OpeningsSection';

function opportunities(occupation: Occupation, place: Place, feed: JobsSnapshot, now: number) {
  const link = pickDirectoryLink(occupation, place, feed.postings, now);
  if (!link) return null;
  // Keep the same expiry, geography and occupation rules as the Jobs directory.
  const field = fieldForNoc(occupation.noc);
  const matches = jobSearch(link.query, true);
  const jobs = feed.postings.filter(job =>
    isListed(job, now, link.scoped ? place.id : null) &&
    (field ? job.fields?.includes(field) : matches(job))
  ).sort((a, b) => (b.postedDate ?? '').localeCompare(a.postedDate ?? '') || a.title.localeCompare(b.title));
  return { ...link, jobs: jobs.slice(0, 2) };
}

function Role({ occupation, place, feed, now, outlooks }: {
  occupation: Occupation; place: Place; feed?: JobsSnapshot; now: number; outlooks?: OutlookTable;
}) {
  const results = useMemo(() => feed && opportunities(occupation, place, feed, now), [occupation, place, feed, now]);
  const outlook = outlooks && lookupOutlook(outlooks, occupation.noc, place);
  const profile = occupationProfilePath(occupation.noc, place.id);
  return <div className="plan-role">
    <h3 className="h3">{occupation.title}</h3>
    <p>NOC {occupation.noc} · {outlook
      ? <>{outlook.label} outlook · {outlook.geo.name} {outlook.fallback ? '(province)' : '(economic region)'} · {outlooks?.edition}</>
      : 'No outlook available'}</p>
    <p><Link className="link" to={profile}>Pay and hiring requirements</Link> · <Link className="link" to={profile + '#licensing'}>Licensing in {place.province}</Link></p>
    {results ? <>
      <p>{results.scoped ? 'In the selected area' : 'Across Canada · no local match'} · <Link className="link" to={results.href}>
        {results.count} {results.count === 1 ? 'posting' : 'postings'} {results.query ? 'with “' + results.query + '” in the title' : 'in this field'}</Link></p>
      <ul>{results.jobs.map(job => <li key={job.id}>
        <Link className="link" to={'/jobs?job=' + encodeURIComponent(job.id)}>{job.title}</Link> · {job.employer} · {job.location} · checked {formatDate(job.retrievedAt)}
      </li>)}</ul>
    </> : feed && <p>No matching posting in this directory. <Link className="link" to={profile + '#search'}>Check Job Bank</Link></p>}
  </div>;
}

/** Always look up current listings. A saved pay assumption can outlive its source posting. */
export function PlanCareers({ place, codes }: { place: Place; codes: (string | null)[] }) {
  const occupations = useJSON<Occupation[]>('occupations.json');
  const outlooks = useJSON<OutlookTable>('outlooks.json');
  const jobs = useJSON<JobsSnapshot>(JOBS_INDEX);
  const now = useJobsTime(jobs.data);
  const selected = [...new Set(codes.filter((code): code is string => !!code))];
  return <>
    {selected.length > 0 && <>
      {(occupations.loading || outlooks.loading || jobs.loading) && <p role="status">Looking up jobs and regional outlooks…</p>}
      {(occupations.error || outlooks.error || jobs.error) && <p role="alert">Some career information could not be loaded. Reload to check the latest snapshot.</p>}
      {occupations.data && selected.map(code => {
        const occupation = occupations.data!.find(o => o.noc === code);
        return occupation ? <Role key={code} occupation={occupation} place={place} feed={jobs.data} outlooks={outlooks.data} now={now} />
          : <p key={code}>NOC {code} is missing from the current directory.</p>;
      })}
      <p>The directory covers selected employers. Check the original posting for availability, duties and work authorization requirements.</p>
    </>}
    <Link className="link" to="/jobs/careers">Compare careers and job offers →</Link>
  </>;
}
