import type { Occupation, Place } from '../../types/contract';
import type { Loadable } from '../../data/useJSON';
import type { JobSearchConfig } from '../../adapters/jobs';
import { fieldForNoc } from '../../lib/occupationLinks';
import { JobBankLinks } from '../jobs/JobBankLinks';
import { ButtonLink } from '../ui/Button';
import { Disclosure } from '../ui/Disclosure';

/** Link into the Jobs directory, reusing its URL params (field, q, area). */
export function jobsDirectoryHref(occupation: Occupation, place: Place | null): string {
  const params = new URLSearchParams();
  const field = fieldForNoc(occupation.noc);
  // A curated field is exact; otherwise search by a typical job title, since NOC titles are group names.
  if (field) params.set('field', field);
  else params.set('q', occupation.examples?.[0] ?? occupation.title);
  if (place) params.set('area', place.id);
  return `/jobs?${params.toString()}`;
}

export function OpeningsSection({ occupation, place }: { occupation: Occupation; place: Place | null }) {
  const field = fieldForNoc(occupation.noc);
  const query = occupation.examples?.[0] ?? occupation.title;
  return (
    <div className="ppanel">
      <p className="ppanel__text">
        Our jobs directory lists openings from selected employer boards and collections, with the job description and a link to the original posting. It is not the whole market, so an empty result does not mean nobody is hiring.
      </p>
      <div className="cluster">
        <ButtonLink to={jobsDirectoryHref(occupation, place)} variant="primary" size="sm" iconRight="arrowRight">
          {field ? 'Browse matching openings' : `Search the directory for “${query}”`}
          {place ? ` near ${place.name}` : ''}
        </ButtonLink>
      </div>
      {!field && <p className="ppanel__note">Searches the directory for a typical title in this group; the other titles are listed at the top of this page.</p>}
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
