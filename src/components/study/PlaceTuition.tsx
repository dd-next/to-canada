import { Link } from 'react-router-dom';
import { useJSON } from '../../data/useJSON';
import { formatCAD, isTerritory } from '../../lib/format';
import { provinceName } from '../../lib/places';
import type { Place } from '../../types/contract';
import type { StudentBudgetData } from '../../types/study-costs';
import { SourceNote } from '../ui/SourceNote';

export default function PlaceTuition({ place }: { place: Place }) {
  const feed = useJSON<StudentBudgetData>('study/student-budget.json');
  const data = feed.data;
  const amounts = data?.byProvince[place.province];
  const scope = isTerritory(place.geo.province) ? 'Territorial' : 'Provincial';
  return <section className="study-block" aria-label={scope + ' tuition'}>
    <h3 className="h3">International tuition in {provinceName(place.province)}</h3>
    {feed.loading && <p role="status">Loading {scope.toLowerCase()} tuition…</p>}
    {feed.error && <p role="alert">{scope} tuition could not be loaded. Reload to try again.</p>}
    {data && <>
      <p>Average fees for full-time international degree students in {data.period}, current CAD. Each school publishes its program fees.</p>
      <dl className="study-kpis">{(['undergraduate', 'graduate'] as const).map(level => {
        const point = amounts?.[level];
        return <div key={level}><dt>{level === 'undergraduate' ? 'Undergraduate' : 'Graduate'}</dt>
          <dd>{formatCAD(point?.value)}</dd><small>{point?.value == null ? 'No published ' + scope.toLowerCase() + ' amount' : point.flags.includes('preliminary') ? 'Preliminary ' + scope.toLowerCase() + ' estimate' : scope + ' estimate'}</small></div>;
      })}</dl>
      <SourceNote sourceId={data.sourceId} period={data.period} />
    </>}
    <div className="study-actions"><Link to={`/study/costs?province=${place.province}`}>Compare tuition and graduate earnings</Link>
      <Link to={`/budget?place=${place.id}&student=1`}>Build a student budget for {place.name}</Link></div>
  </section>;
}
