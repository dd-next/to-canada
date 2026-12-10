import { useMemo } from 'react';
import type { Occupation, Place } from '../../types/contract';
import type { DirectoryPosting, JobsSnapshot } from '../../types/jobs';
import { useJSON } from '../../data/useJSON';
import { countMatches, JOBS_INDEX } from '../jobs/search';
import type { Loadable } from '../../data/useJSON';
import type { JobSearchConfig } from '../../adapters/jobs';
import { fieldForNoc } from '../../lib/occupationLinks';
import { JobBankLinks } from '../jobs/JobBankLinks';
import { ButtonLink } from '../ui/Button';
import { Disclosure } from '../ui/Disclosure';

/** "Software engineers and designers" -> "Software engineer": the core phrase of an official group title, singularised. */
export function corePhrase(title: string): string {
  const head = title.split(/\s+and\s+|,|;|\(/)[0].trim();
  const words = head.split(/\s+/);
  const last = words[words.length - 1] ?? '';
  const single = /ies$/i.test(last) ? last.replace(/ies$/i, 'y') : /(ss|us)$/i.test(last) ? last : /s$/i.test(last) ? last.slice(0, -1) : last;
  return [...words.slice(0, -1), single].join(' ');
}

export interface DirectoryLink {
  href: string;
  /** Search text shown to the user (empty for a curated field). */
  query: string;
  count: number;
  scoped: boolean;
}

/**
 * Best link into the Jobs directory (reusing its field, q and area params) that is known to return something:
 * the curated field when mapped, otherwise the candidate phrase with the most matches. Null when nothing matches.
 */
export function pickDirectoryLink(occupation: Occupation, place: Place | null, postings: DirectoryPosting[], now: number): DirectoryLink | null {
  const field = fieldForNoc(occupation.noc);
  for (const scoped of place ? [true, false] : [false]) {
    const area = scoped ? place!.id : null;
    const make = (params: Record<string, string>) => {
      const q = new URLSearchParams(params);
      if (area) q.set('area', area);
      return `/jobs?${q.toString()}`;
    };
    if (field) {
      const count = postings.filter((j) => j.fields?.includes(field) && (!j.validThrough || Date.parse(j.validThrough) > now) && (!area || j.placeIds.includes(area))).length;
      if (count) return { href: make({ field }), query: '', count, scoped };
      continue;
    }
    const candidates = [...new Set([corePhrase(occupation.title), occupation.title, ...(occupation.examples ?? [])])];
    let best: { q: string; count: number } | null = null;
    for (const q of candidates) {
      const count = countMatches(postings, q, now, area);
      if (count > (best?.count ?? 0)) best = { q, count };
    }
    if (best) return { href: make({ q: best.q }), query: best.q, count: best.count, scoped };
  }
  return null;
}

export function OpeningsSection({ occupation, place }: { occupation: Occupation; place: Place | null }) {
  const feed = useJSON<JobsSnapshot>(JOBS_INDEX);
  const now = useMemo(() => Date.now(), []);
  const link = useMemo(() => (feed.data ? pickDirectoryLink(occupation, place, feed.data.postings, now) : null), [feed.data, occupation, place, now]);
  return (
    <div className="ppanel">
      <p className="ppanel__text">
        Our jobs directory lists openings from selected employer boards and collections, with the job description and a link to the original posting. It is not the whole market, so an empty result does not mean nobody is hiring.
      </p>
      <div className="cluster">
        {feed.loading ? (
          <p className="ppanel__note" role="status">Checking the directory…</p>
        ) : link ? (
          <ButtonLink to={link.href} variant="primary" size="sm" iconRight="arrowRight">
            {link.query ? `Search the directory for “${link.query}”` : 'Browse matching openings'} ({link.count}
            {link.count === 1 ? ' opening' : ' openings'}
            {place && link.scoped ? ` near ${place.name}` : ''})
          </ButtonLink>
        ) : (
          <ButtonLink to="/jobs" variant="outline" size="sm" iconRight="arrowRight">
            Browse the jobs directory
          </ButtonLink>
        )}
      </div>
      {!feed.loading && !link && !feed.error && <p className="ppanel__note">No opening in our directory matches this occupation right now. The Job Bank searches below cover the wider market.</p>}
      {feed.error && <p className="ppanel__note">The directory could not be checked ({feed.error.message}).</p>}
      {link && place && !link.scoped && <p className="ppanel__note">Nothing matches near {place.name}, so this searches across Canada.</p>}
      {/* STAGE 2: job vacancies and offered wages (Statistics Canada Job Vacancy and Wage Survey) add a "Vacancies" panel here. */}
      <Disclosure summary="About the “open to international candidates” filter" variant="plain">
        <p className="ppanel__text">
          Employers decide whether to mark a posting as open to candidates outside Canada. A posting without the mark is not proof the job is closed to you, and every posting has its own requirements.
        </p>
      </Disclosure>
    </div>
  );
}

export function SearchSection({ occupation, place, jobs }: { occupation: Occupation; place: Place | null; jobs: Loadable<JobSearchConfig> }) {
  const hasCity = !!place && !!jobs.data?.placeLocations?.[place.id]?.jbCityId;
  return (
    <div className="ppanel">
      <p className="ppanel__text">Job Bank is the Government of Canada’s job board. These searches open on Job Bank, filtered to this occupation group{place && hasCity ? ` near ${place.name}` : ''}.</p>
      <JobBankLinks config={jobs.data} place={place} occupation={occupation} noc={occupation.noc} />
      {!place && <p className="ppanel__note">Choose a place above to add searches near it.</p>}
      {place && !hasCity && jobs.data && <p className="ppanel__note">Job Bank has no city location recorded for {place.name} in this snapshot, so only Canada-wide searches are offered.</p>}
      {jobs.error && <p className="ppanel__note">Job search settings could not be loaded ({jobs.error.message}); the general Job Bank page is still linked.</p>}
    </div>
  );
}
