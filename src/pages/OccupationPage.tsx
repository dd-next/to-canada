import { useEffect, useMemo, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import type { Occupation, WageTable } from '../types/contract';
import type { OutlookTable } from '../types/outlooks';
import type { VacancyTable } from '../types/vacancies';
import type { RegulationTable } from '../types/regulation';
import type { JobSearchConfig } from '../adapters/jobs';
import { useExplorer } from '../data/explorer';
import { useJSON } from '../data/useJSON';
import { PRODUCT } from '../config';
import { useSearchParamState } from '../lib/state';
import { OccupationFinder } from '../components/jobs/OccupationFinder';
import { OpeningsSection, SearchSection } from '../components/occupation/OpeningsSection';
import { OccupationStudy } from '../components/study/OccupationStudy';
import { LicensingSection } from '../components/occupation/LicensingSection';
import { OutlookSection } from '../components/occupation/OutlookSection';
import { VacanciesSection } from '../components/occupation/VacanciesSection';
import { WagesSection } from '../components/occupation/WagesSection';
import { ProfileSection } from '../components/place/ProfileSection';
import { EmptyState } from '../components/ui/EmptyState';
import { Kicker } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import '../styles/place.css';
import '../styles/occupation.css';

/**
 * Occupation profile: /jobs/occupation/:noc?place=<placeId>.
 *
 * Sections are listed in SECTIONS so that later stages add one entry each:
 *   Stage 2 added 'vacancies' (Statistics Canada Job Vacancy and Wage Survey) after 'wages'. Offered wages stay
 *     separate from the Job Bank wages: the section shows both side by side and never merges them.
 *   Stage 3 added 'licensing' (regulated professions by province or territory, from regulation.json) before 'openings'.
 */
interface SectionSpec {
  id: string;
  title: string;
  dek?: string;
  render: () => ReactNode;
}

function usePageTitle(title: string) {
  useEffect(() => {
    const prev = document.title;
    document.title = title;
    return () => {
      document.title = prev;
    };
  }, [title]);
}

export default function OccupationPage() {
  const { noc = '' } = useParams();
  const core = useExplorer();
  const occupations = useJSON<Occupation[]>('occupations.json');
  const occupation = occupations.data?.find((o) => o.noc === noc) ?? null;
  const [placeParam, setPlaceParam] = useSearchParamState('place');
  const place = placeParam ? (core.placeById.get(placeParam) ?? null) : null;
  const known = !!occupation;
  const outlooks = useJSON<OutlookTable>(known ? 'outlooks.json' : null);
  const wages = useJSON<WageTable>(known ? 'wages.json' : null);
  const vacancies = useJSON<VacancyTable>(known && place ? 'vacancies.json' : null);
  const regulation = useJSON<RegulationTable>(known ? 'regulation.json' : null);
  const jobs = useJSON<JobSearchConfig>(known ? 'job_search.json' : null);
  const { hash } = useLocation();
  const hashReady = !!occupation && !outlooks.loading && !wages.loading && !regulation.loading;
  useEffect(() => {
    // Links such as /jobs/occupation/42202#licensing scroll to the section once its data has rendered.
    if (!hash || !hashReady) return;
    let id = '';
    try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (!el) return;
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, hashReady]);
  usePageTitle(occupation ? `${occupation.title} — occupation profile — ${PRODUCT.name}` : `Occupation profile — ${PRODUCT.name}`);

  const placeOptions = useMemo(
    () => [{ value: '', label: 'Choose a place' }, ...[...core.places].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.id, label: `${p.name}, ${p.province}` }))],
    [core.places],
  );

  if (occupations.loading) return <div className="page occ"><p className="app-status" role="status">Loading occupation…</p></div>;
  if (occupations.error)
    return (
      <div className="page occ">
        <EmptyState title="The occupation list could not be loaded"><p>Reload this page to try again.</p></EmptyState>
      </div>
    );
  if (!occupation)
    return (
      <div className="page occ">
        <Kicker>Jobs · Occupation profile</Kicker>
        <h1 className="h1">No occupation with code “{noc}”.</h1>
        <p className="dek">Occupations use Statistics Canada’s five-digit NOC 2021 codes. Search by name or code to find the one you mean.</p>
        <div className="occ__find"><OccupationFinder occupations={occupations.data} placeId={place?.id} label="Find an occupation" /></div>
      </div>
    );

  const placeHref = (id: string) => `/jobs/occupation/${occupation.noc}?place=${encodeURIComponent(id)}`;
  const SECTIONS: SectionSpec[] = [
    {
      id: 'outlook',
      title: 'Employment outlook',
      dek: 'ESDC’s three-year assessment of employment prospects, by economic region.',
      render: () => <OutlookSection occupation={occupation} place={place} places={core.places} outlooks={outlooks} placeHref={placeHref} />,
    },
    {
      id: 'wages',
      title: 'Wages',
      dek: 'What people employed in this occupation earn, from Job Bank.',
      render: () => <WagesSection occupation={occupation} place={place} wages={wages} />,
    },
    {
      id: 'vacancies',
      title: 'Vacancies and advertised pay',
      dek: 'What employers are recruiting for and the hourly wage they offer, from Statistics Canada.',
      render: () => <VacanciesSection occupation={occupation} place={place} vacancies={vacancies} wages={wages} />,
    },
    {
      id: 'licensing',
      title: 'Licensing and regulation',
      dek: 'Whether this work is regulated in each province or territory, who regulates it and the route for people trained abroad.',
      render: () => <LicensingSection occupation={occupation} place={place} regulation={regulation} />,
    },
    {
      id: 'study-routes',
      title: 'Study routes',
      render: () => <OccupationStudy occupation={occupation} place={place} compact />,
    },
    {
      id: 'openings',
      title: 'Openings',
      dek: 'Search results from our jobs directory.',
      render: () => <OpeningsSection occupation={occupation} place={place} />,
    },
    {
      id: 'search',
      title: 'Search Job Bank',
      dek: 'Official searches for this occupation group.',
      render: () => <SearchSection occupation={occupation} place={place} jobs={jobs} />,
    },
  ];

  return (
    <div className="page occ">
      <header className="occ__head">
        <Link className="link occ__back" to="/jobs">← Jobs</Link>
        <Kicker>Occupation profile · NOC {occupation.noc}</Kicker>
        <h1 className="h1">{occupation.title}</h1>
        <p className="dek">
          NOC {occupation.noc} · TEER {occupation.teer} · {occupation.broadTitle}
        </p>
        {occupation.examples && occupation.examples.length > 0 && (
          <p className="occ__examples">
            <span className="label">Example job titles</span> {occupation.examples.join(' · ')}
          </p>
        )}
        <div className="occ__controls">
          <Select label="See it for a place" value={place?.id ?? ''} onChange={(v) => setPlaceParam(v || null, { replace: true })} options={placeOptions} />
          <OccupationFinder occupations={occupations.data} placeId={place?.id} label="Another occupation" />
        </div>
      </header>
      <div className="occ__body">
        {SECTIONS.map((s, i) => (
          <ProfileSection key={s.id} id={s.id} num={String(i + 1).padStart(2, '0')} title={s.title} dek={s.dek}>
            {s.render()}
          </ProfileSection>
        ))}
      </div>
    </div>
  );
}
