import { useCore } from '../../data/core';
import { formatDate } from '../../lib/format';
import type { Campus, StudySchool } from '../../types/study';

export function VerificationLinks() {
  const { sourceById } = useCore();
  const links = [
    ['ircc-dli', 'DLI list'],
    ['ircc-study-policy-eligibility', 'PGWP requirements'],
    ['ircc-study-policy-fields', 'Field of study list'],
  ];
  return <span className="study-links">{links.map(([id, label]) => {
    const source = sourceById.get(id);
    return source && <a href={source.url} key={id}>{label}</a>;
  })}</span>;
}

export function ProgramCaveat() {
  return <p className="study-note">Not every program at a listed school qualifies. Check its type and length, the field of study for most college programs, language test requirements and how the program is delivered. <VerificationLinks /></p>;
}

export default function SchoolListing({ school, campuses }: { school: StudySchool; campuses: Campus[] }) {
  const listed = campuses.filter(c => c.pgwpListed);
  const other = campuses.filter(c => !c.pgwpListed);
  const cities = (group: Campus[]) => [...new Set(group.map(c => [c.city, c.province].filter(Boolean).join(', ')))].join(' · ');
  const localNames = [...new Set(campuses.map(c => c.institutionName))];
  const displayName = localNames.length === 1 ? localNames[0] : school.name;
  const details = new Map<string, { text: string; places: Set<string> }>();
  for (const campus of listed) {
    for (const program of campus.pgwpPrograms) {
      if (!program.url) continue;
      const entry = details.get(program.url) ?? { text: program.text, places: new Set<string>() };
      entry.places.add(campus.city || campus.province);
      details.set(program.url, entry);
    }
  }
  return <article className="study-school">
    <div className="study-school__heading">
      <h3 className="h3">{displayName}</h3>
      <span className="mono">DLI {school.dliNumber}</span>
    </div>
    <p>{school.publicPrivate} · {school.institutionType ?? 'Institution type unavailable'}</p>
    <p className="study-version">IRCC list updated <time dateTime={school.sourceUpdated}>{formatDate(school.sourceUpdated)}</time></p>
    {listed.length > 0 && <p><strong>Listed by IRCC as offering PGWP-eligible programs</strong><br />{cities(listed)}</p>}
    {other.length > 0 && <p><strong>No PGWP listing for these campuses in this edition</strong><br />{cities(other)}</p>}
    {details.size > 0 && <ul className="study-detail-links">{[...details].map(([url, item]) =>
      <li key={url}><a href={url}>{item.text} — {[...item.places].join(', ')}</a></li>)}</ul>}
    <ProgramCaveat />
  </article>;
}
