import { useMemo, useRef } from 'react';
import { useCore } from '../data/core';
import { useJSON } from '../data/useJSON';
import { useUrlState } from '../lib/state';
import { formatDate, formatNumber } from '../lib/format';
import { Button, ButtonAnchor } from '../components/ui/Button';
import { Disclosure } from '../components/ui/Disclosure';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import type { DirectoryPosting, JobsSnapshot } from '../types/jobs';
import '../styles/jobs.css';

const PAGE_SIZE = 20;
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function JobResults({ snapshot }: { snapshot: JobsSnapshot }) {
  const { places } = useCore();
  const [params, update] = useUrlState();
  const heading = useRef<HTMLHeadingElement>(null);
  const query = params.get('q') ?? '';
  const area = params.get('area') ?? '';
  const collection = params.get('collection') ?? '';
  const mode = params.get('mode') ?? '';
  const filtering = Boolean(query || area || collection || mode);

  const sorted = useMemo(() => [...snapshot.postings].sort((a, b) =>
    (b.postedDate ?? '').localeCompare(a.postedDate ?? '') || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
  ), [snapshot]);

  const results = useMemo(() => {
    const words = fold(query).trim().split(/\s+/).filter(Boolean);
    return sorted.filter((job) => {
      if (area && !job.placeIds.includes(area)) return false;
      if (collection && !job.collections.includes(collection)) return false;
      if (mode && job.workplace !== mode) return false;
      const text = fold([job.title, job.employer, job.location].join(' '));
      return words.every((word) => text.includes(word));
    });
  }, [sorted, query, area, collection, mode]);

  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const requested = Number(params.get('page'));
  const page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(requested, pages)) : 1;
  const change = (key: string, value: string) => update({ [key]: value || null, page: null }, { replace: key === 'q' });
  const clear = () => update({ q: null, area: null, collection: null, mode: null, page: null });
  const go = (number: number) => {
    update({ page: number === 1 ? null : number });
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  };

  return <>
    <section className="jobs__filters" aria-label="Filter jobs">
      <div className="field jobs__search">
        <label className="field__label label" htmlFor="job-search">Search jobs</label>
        <input id="job-search" type="search" placeholder="Role, employer or location" value={query} onChange={(e) => change('q', e.target.value)} />
      </div>
      <Select label="City area" value={area} onChange={(value) => change('area', value)}
        options={[{ value: '', label: 'Across Canada' }, ...places.map((p) => ({ value: p.id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label))]} />
      <Select label="Work arrangement" value={mode} onChange={(value) => change('mode', value)}
        options={[{ value: '', label: 'All arrangements' }, ...['Remote', 'Hybrid', 'On-site'].map((v) => ({ value: v, label: v }))]} />
      <Select label="Collection" value={collection} onChange={(value) => change('collection', value)}
        options={[{ value: '', label: 'All collections' }, ...Object.entries(snapshot.sources).map(([id, source]) => ({ value: id, label: source.name }))]} />
    </section>
    <div className="jobs__summary">
      <h2 ref={heading} tabIndex={-1} aria-live="polite">{formatNumber(results.length)} {results.length === 1 ? 'opening' : 'openings'}</h2>
      {filtering && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
    </div>
    {results.length === 0 && <EmptyState title="No matching openings">
      <p>{filtering ? 'Try another role, a nearby city or a broader collection.' : 'Check back after the next employer-board refresh.'}</p>
    </EmptyState>}
    <ul className="jobs__list">
      {results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((job) =>
        <JobRow key={job.id} job={job} snapshot={snapshot} />)}
    </ul>
    {pages > 1 && <nav className="jobs__pagination" aria-label="Job result pages">
      <Button disabled={page <= 1} onClick={() => go(page - 1)}>Previous</Button>
      <span>Page {page} of {pages}</span>
      <Button disabled={page >= pages} onClick={() => go(page + 1)}>Next</Button>
    </nav>}
  </>;
}

function JobRow({ job, snapshot }: { job: DirectoryPosting; snapshot: JobsSnapshot }) {
  const previousCheck = job.retrievedAt !== snapshot.checkedAt;
  return <li className="jobs__row">
    <div>
      <p className="jobs__employer">{job.employer}</p>
      <h3>{job.title}</h3>
      <p className="jobs__location">{job.location}{job.workplace && <span> · {job.workplace}</span>}</p>
      <p className="jobs__origin">{job.collections.map((id, index) =>
        <span key={id}>{index > 0 && ' · '}<a href={snapshot.sources[id].url}>{snapshot.sources[id].name}</a></span>)}</p>
    </div>
    <div className="jobs__action">
      <ButtonAnchor href={job.url} size="sm" aria-label={`View opening for ${job.title} at ${job.employer}`}>View opening</ButtonAnchor>
      {job.postedDate && <span>Published {formatDate(job.postedDate)}</span>}
      {previousCheck && <span>Last verified {formatDate(job.retrievedAt)}</span>}
    </div>
  </li>;
}

export default function JobsPage() {
  const feed = useJSON<JobsSnapshot>('jobs.json');
  const daysSinceCheck = feed.data ? Math.floor((Date.now() - Date.parse(feed.data.checkedAt)) / 86_400_000) : 0;
  const collectionUnavailable = feed.data && Object.values(feed.data.sources).some((s) => !s.available);
  return <div className="page jobs">
    <SectionHeader level={1} title="Jobs in Canada" dek="Find roles and internships in Canada and apply on the employer’s careers site." />
    {feed.loading && <p className="app-status" role="status">Loading openings…</p>}
    {feed.error && <EmptyState title="The jobs directory could not be loaded"><p>Reload this page to try again.</p></EmptyState>}
    {feed.data && <>
      <div className="jobs__provenance">
        <p>Employer boards checked <time dateTime={feed.data.checkedAt}>{formatDate(feed.data.checkedAt)}</time></p>
        <Disclosure variant="plain" summary="Sources and coverage">
          <p>Openings are discovered through {Object.values(feed.data.sources).map((source, i) =>
            <span key={source.url}>{i > 0 && ', '}<a className="link" href={source.url}>{source.name}</a>{!source.available && ' (refresh unavailable)'}</span>)}.
            {' '}Each listing links to an employer posting on Greenhouse, Lever or Ashby with a Canadian location.
            Canada-wide roles appear under “Across Canada”. Check the employer’s current requirements before applying.</p>
        </Disclosure>
      </div>
      {daysSinceCheck >= 2 && <p className="jobs__notice" role="status">
        This snapshot was last checked {daysSinceCheck} days ago. Check the employer’s page for current availability.
      </p>}
      {collectionUnavailable && <p className="jobs__notice" role="status">Some collections could not be refreshed. See Sources and coverage for details.</p>}
      {feed.data.failedBoards.length > 0 && <p className="jobs__notice" role="status">
        {feed.data.failedBoards.length} employer {feed.data.failedBoards.length === 1 ? 'board was' : 'boards were'} unavailable during this refresh. Retained listings show their last verification date.
      </p>}
      <JobResults snapshot={feed.data} />
    </>}
  </div>;
}
