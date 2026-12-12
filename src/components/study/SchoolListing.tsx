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
  return <p className="study-note">A DLI listing cannot guarantee a PGWP. Eligibility varies by program and campus. Check its type and length, the field of study for most college programs, language test requirements and how the program is delivered. <VerificationLinks /></p>;
}

function CampusRows({ campuses }: { campuses: Campus[] }) {
  const rows = new Map<string, { campus: Campus; cities: Set<string> }>();
  for (const campus of campuses) {
    const key = JSON.stringify([campus.institutionName, campus.province, campus.sourceCity, campus.campus, campus.pgwpPrograms]);
    const row = rows.get(key) ?? { campus, cities: new Set<string>() };
    if (campus.city) row.cities.add(campus.city);
    rows.set(key, row);
  }
  return <ul className="study-detail-links">{[...rows].map(([key, { campus, cities }]) => {
    const labels = [campus.institutionName];
    if (campus.campus && campus.campus !== campus.sourceCity && !cities.has(campus.campus)) labels.push(campus.campus);
    labels.push([[...cities].join(', '), campus.province].filter(Boolean).join(', '));
    const label = labels.join(' · ');
    const links = campus.pgwpPrograms.flatMap(p => p.url ? [<a key={p.url} href={p.url}>{p.text} — {label}</a>] : []);
    return <li key={key}>{links.length ? links : label}</li>;
  })}</ul>;
}

export default function SchoolListing({ school, campuses, matchedName }: { school: StudySchool; campuses: Campus[]; matchedName?: string }) {
  const listed = campuses.filter(c => c.pgwpListed);
  const other = campuses.filter(c => !c.pgwpListed);
  const localNames = [...new Set(campuses.map(c => c.institutionName))];
  const displayName = matchedName ?? (localNames.length === 1 ? localNames[0] : school.name);
  return <article className="study-school">
    <div className="study-school__heading">
      <h3 className="h3">{displayName}</h3>
      <span className="mono">DLI {school.dliNumber}</span>
    </div>
    <p>{school.publicPrivate} · {school.institutionType ?? 'Institution type unavailable'}</p>
    <p className="study-version">IRCC list updated <time dateTime={school.sourceUpdated}>{formatDate(school.sourceUpdated)}</time></p>
    {listed.length > 0 && <><p><strong>Listed by IRCC as offering PGWP-eligible programs</strong></p><CampusRows campuses={listed} /></>}
    {other.length > 0 && <><p><strong>No PGWP listing for these campuses in this edition</strong></p><CampusRows campuses={other} /></>}
    <ProgramCaveat />
  </article>;
}
