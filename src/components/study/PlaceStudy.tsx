import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useJSON } from '../../data/useJSON';
import { EmptyState } from '../ui/EmptyState';
import { formatDate } from '../../lib/format';
import type { Place } from '../../types/contract';
import type { Campus, SchoolDirectory, StudySchool } from '../../types/study';
import SchoolListing from './SchoolListing';
import PlaceTuition from './PlaceTuition';
import PermitAllocationNote from './PermitAllocationNote';
import PlacePermits from './PlacePermits';
import '../../styles/study.css';

function SchoolGroup({ label, entries }: { label: string; entries: { school: StudySchool; campuses: Campus[] }[] }) {
  const [open, setOpen] = useState(false);
  return <details className="study-group" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{label} ({entries.length})</summary>
    {open && <div className="study-list">{entries.map(({ school, campuses }) =>
      <SchoolListing key={school.dliNumber} school={school} campuses={campuses} />)}</div>}
  </details>;
}

export default function PlaceStudy({ place }: { place: Place }) {
  const section = useRef<HTMLDivElement>(null);
  const { hash } = useLocation();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (hash !== '#study') return;
    setVisible(true);
    const frame = requestAnimationFrame(() => section.current?.closest('section')?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [hash]);
  useEffect(() => {
    if (visible || !section.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setVisible(true);
    }, { rootMargin: '350px 0px' });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [visible]);
  return <div ref={section} tabIndex={-1}>
    {visible || hash === '#study' ? <PlaceStudyDetails place={place} /> :
      <button type="button" className="linkbtn" onClick={() => {
        setVisible(true);
        section.current?.focus({ preventScroll: true });
      }}>Load Study details for {place.name}</button>}
  </div>;
}

function PlaceStudyDetails({ place }: { place: Place }) {
  const feed = useJSON<SchoolDirectory>('study/schools.json');
  const groups = new Map<string, { school: StudySchool; campuses: Campus[] }[]>();
  for (const school of feed.data?.schools ?? []) {
    const campuses = school.campuses.filter(c => c.placeId === place.id);
    if (!campuses.length) continue;
    const type = school.institutionType ?? 'Institution type unavailable';
    const entries = groups.get(type) ?? [];
    entries.push({ school, campuses });
    groups.set(type, entries);
  }
  return <>
    <PermitAllocationNote province={place.province} />
    <PlacePermits place={place} />
    <PlaceTuition place={place} />
    <h3 className="h3">Designated learning institutions</h3>
    <p className="study-note">IRCC lists a campus city in {place.statLabel} for these schools. {feed.data && <>List updated {formatDate(feed.data.sourceUpdated)}. </>}IRCC can group several campuses under one city. Expand an institution type to check the listings and official links.</p>
    {feed.loading && <p role="status">Loading schools…</p>}
    {feed.error && <EmptyState title="School directory could not be loaded">Reload the page to try again.</EmptyState>}
    {feed.data && !groups.size && <EmptyState title="No campus matched this place in the IRCC directory" />}
    {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([label, entries]) => <SchoolGroup label={label} entries={entries} key={label} />)}
    <div className="study-actions"><Link to={`/study/schools?place=${encodeURIComponent(place.id)}`}>Browse the school directory for {place.name}</Link></div>
  </>;
}
