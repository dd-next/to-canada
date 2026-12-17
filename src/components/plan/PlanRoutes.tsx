import { Link } from 'react-router-dom';
import { useJSON } from '../../data/useJSON';
import { formatCAD, formatDate } from '../../lib/format';
import type { Place, ProgramRecord } from '../../types/contract';
import { candidateSummary, reviewedOn, FUNDS, isRoute, outcome, pathways, ROUTES, type Candidate } from '../../model/immigrationExplorer';
import { applyPilotClosure, programMatchesPlace } from '../immigration/programGroups';

export function PlanRoutes({ place, candidate }: { place: Place; candidate: Candidate | null }) {
  const programs = useJSON<ProgramRecord[]>('programs.json');
  const profile = candidate && candidateSummary(candidate);
  const chosen = profile?.chosen ?? null;
  const records = programs.data?.map(p => applyPilotClosure(p));
  const route = records?.find(p => p.id === chosen);
  const assessment = candidate && pathways(candidate).find(p => p.id === chosen);
  const related = records?.filter(p => p.id !== chosen && programMatchesPlace(p, place) &&
    p.status?.value !== 'closed' && p.status?.value !== 'paused' &&
    ((isRoute(p.id) && profile?.programs.includes(p.id)) ||
      (p.jurisdiction === place.province && !p.parentId && ['provincial_nominee', 'quebec'].includes(p.category))));
  return <>
    {candidate && profile ? <>
      {profile.profile && <p>{profile.profile}</p>}
      {profile.crs !== null && <p>CRS {profile.crs} · {candidate.score !== null ? 'Entered score' : 'Simplified estimate'} · <Link className="link" to="/immigration/express-entry/rounds">Check past draws</Link></p>}
      {chosen && <p>Selected route · <Link className="link" to={'/immigration/programs?program=' + encodeURIComponent(chosen)}>
        {route?.name ?? (isRoute(chosen) ? ROUTES[chosen] : chosen)}</Link>
        {route && !programMatchesPlace(route, place) && <strong> · Destination match unconfirmed. Check the program area.</strong>}
        {route?.status && <> · {route.status.value.replace('_', ' ')} · source checked {formatDate(route.lastChecked)}</>}
      </p>}
      {assessment && <p>{outcome(assessment) === 'aligned' ? 'Selected criteria met.' :
        outcome(assessment) === 'gap' ? 'One or more criteria did not match.' : 'Some criteria are unknown.'} {assessment.review}</p>}
      {isRoute(chosen) && <p>
        {profile.funds === null ? 'Complete your family details to check settlement funds.' :
          profile.funds === 0 ? 'Possible proof of funds exemption. Confirm with IRCC.' :
            <>Proof of funds for {candidate.family} · <strong>{formatCAD(profile.funds)}</strong>. This is a separate requirement. Do not add it to spending.</>}
        {' '}<a className="link" href={FUNDS[chosen].url}>IRCC requirements</a> · checked {formatDate(reviewedOn(chosen))}
      </p>}
    </> : <p>Save a candidate profile to review selected requirements and settlement funds here.</p>}
    {programs.error && <p role="alert">The program directory could not be loaded. Check the official program area before applying.</p>}
    {!!related?.length && <p>Other routes to research in {place.province} · {related.map((p, i) =>
      <span key={p.id}>{i > 0 && ' · '}<Link className="link" to={'/immigration/programs?program=' + p.id}>{p.shortName ?? p.name}</Link>
        {' '}({p.jurisdiction === 'federal' ? 'selected criteria' : 'province or territory only'})</span>)}</p>}
    <p>These checks cannot establish eligibility or predict an invitation. <Link className="link" to="/immigration/explorer">Review your answers and official sources →</Link></p>
  </>;
}
