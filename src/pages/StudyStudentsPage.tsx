import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { PlacePermitDetail, permitRange } from '../components/study/PlacePermits';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import { PRODUCT } from '../config';
import { useExplorer } from '../data/explorer';
import { useJSON } from '../data/useJSON';
import { usePageTitle } from '../lib/hooks';
import { formatNumber, formatPeriod } from '../lib/format';
import { buildMetricLayer } from '../lib/layers';
import { useUrlState } from '../lib/state';
import type { StudyPermits } from '../types/study';
import '../styles/study.css';

export default function StudyStudentsPage() {
  const title = 'International students by place';
  usePageTitle(title);
  const core = useExplorer();
  const feed = useJSON<StudyPermits>('study/permits.json');
  const [params, update] = useUrlState();
  const selected = params.get('place') || 'toronto';
  const place = core.placeById.get(selected);
  const data = feed.data;
  const locations = data?.coverage.locationVolumes;
  const metric = core.metricById.get('study_permits_per_1000');
  const layers = useMemo(() => [
    { label: 'Municipalities', members: core.places.filter(p => !p.geo.cma) },
    { label: 'Metropolitan areas', members: core.places.filter(p => p.geo.cma?.level === 'cma' && !p.geo.cmaPart) },
    { label: 'Census agglomerations', members: core.places.filter(p => p.geo.cma?.level === 'ca') },
    { label: 'Provincial parts of a metropolitan area', members: core.places.filter(p => p.geo.cmaPart) },
  ].map(group => ({ ...group, layer: metric && buildMetricLayer(metric, group.members, core.obsIndex) })), [metric, core]);
  const rows = layers.flatMap(({ members, layer, label }) => members.map(p => ({ place: p, datum: layer?.data.get(p.id), label })));
  const rate = (pid: string) => permitRange(data?.byPlace[pid]?.per1000 ?? data?.municipal?.byPlace[pid]?.per1000, 2);
  const ranked = rows.filter(r => r.datum?.rank !== undefined).sort((a, b) => a.datum!.rank! - b.datum!.rank! || a.place.name.localeCompare(b.place.name));
  const others = rows.filter(r => r.datum?.rank === undefined).sort((a, b) => a.place.name.localeCompare(b.place.name));
  return <div className="page study">
    <SectionHeader level={1} title={title} dek="Explore post-secondary study permits that took effect at Canadian schools. The campus location tells you where a school operates. Students may live elsewhere." />
    <div className="study-actions"><a href="#permit-ranking">Compare places</a><Link to="/?metric=study_permits_per_1000">Explore the permit map</Link>
      <Link to="/insights/international-students">Read the international students insight</Link></div>
    {feed.loading && <p role="status">Loading IRCC permit series…</p>}
    {feed.error && <EmptyState title="Study permit series could not be loaded">Reload the page to try again.</EmptyState>}
    {data && <>
      <section className="study-block" aria-label="Permit history by place">
        <Select label="Choose a place" value={selected} onChange={v => update({ place: v })}
          options={[...core.places.map(p => ({ value: p.id, label: p.name + ', ' + p.province })).sort((a, b) => a.label.localeCompare(b.label)),
            ...(!place ? [{ value: selected, label: selected + ' (unavailable)' }] : [])]} />
        {place ? <PlacePermitDetail data={data} place={place} /> : <EmptyState title="Place unavailable">Choose a place in the list.</EmptyState>}
      </section>
      <section className="study-block" id="permit-ranking" aria-labelledby="permit-ranking-title"><h2 className="h2" id="permit-ranking-title">Permits per 1,000 residents</h2>
        <p className="study-note">Places are ranked by the lower bound for the 12 months ending {formatPeriod(data.latestMonth)}, separately for each geographic level. A range wider than 25% of its upper bound, or an open range, is recorded as partial. {layers.find(l => l.layer?.measurementNote)?.layer?.measurementNote}</p>
        {core.municipalStudy.loading && <p role="status">Loading municipal comparisons…</p>}
        {core.municipalStudy.error && <p role="alert">The municipal comparison file could not be loaded. Select a place above for its series.</p>}
        {layers.filter(l => l.layer?.counts.ranked).map(({ label }) => <table key={label} className="data-table study-rank-table"><caption>{label}</caption><thead><tr><th scope="col">Rank</th><th scope="col">Place</th><th scope="col">Per 1,000 residents</th></tr></thead>
          <tbody>{ranked.filter(r => r.label === label).map(r => <tr key={r.place.id}><td>{r.datum?.rank}</td><th scope="row"><Link to={'/place/' + r.place.id + '#study'}>{r.place.name}</Link></th>
            <td>{rate(r.place.id)}</td></tr>)}</tbody></table>)}
        <details className="study-group"><summary>Outside the ranking ({others.length})</summary>
        <ul className="study-campus-flows">{others.map(r => <li key={r.place.id}><Link to={'/place/' + r.place.id + '#study'}>{r.place.name}</Link>
          {' · '}{rate(r.place.id)}<small>{r.datum?.reason ?? 'Comparable rate unavailable'}</small></li>)}</ul></details>
      </section>
      <section className="study-block"><h2 className="h2">How school names and campuses were matched</h2>
        <p className="study-note">For {formatPeriod(data.coverage.firstMonth)} to {formatPeriod(data.coverage.lastMonth)}, IRCC’s published national monthly totals sum to {formatNumber(data.coverage.national)}. The matched school rows account for {permitRange(data.coverage.matched)}, or {permitRange(data.coverage.matchedPercent, 1, '%')} of that volume. The matching target is {data.coverage.targetPercent}%.</p>
        <p className="study-note">Matching covers school names nationwide, including schools outside these cities. The unmatched or ambiguous rows account for {permitRange(data.coverage.unmatched)} more. Assigning five to every suppressed matched cell can put the upper percentage above 100% because IRCC rounds the national and school cells separately.</p>
        {locations && <>
          <h3 className="h3">Where matched schools operate</h3>
          <p className="study-note">Only schools with all campuses in one covered place contribute to its lower bound. The ranges show permits taking effect over the latest 12 months. Each school appears in one group.</p>
          <ul className="study-campus-flows">
            <li>All campuses in one covered place · {permitRange(locations.exclusiveToOnePlace)}</li>
            <li>At least one local campus, with others elsewhere or unresolved · {permitRange(locations.sharedOrPartlyLocated)}</li>
            <li>All campuses outside the covered places · {permitRange(locations.outsideCoveredPlaces)}</li>
            <li>No confirmed local campus and at least one unresolved location · {permitRange(locations.unresolvedWithoutLocatedCampus)}</li>
          </ul>
        </>}
        {data.historicalCoverage && <p className="study-note">Across the full series from {formatPeriod(data.historicalCoverage.firstMonth)} to {formatPeriod(data.historicalCoverage.lastMonth)}, matched schools account for {permitRange(data.historicalCoverage.matchedPercent, 1, '%')} of the national monthly volume.</p>}
        <p className="study-note">IRCC publishes an independently rounded calendar-year count. The 2023 baseline uses that count. The rolling series adds monthly values, including renewals. Shared campuses widen the possible city range.</p>
        <p className="study-actions"><Link to="/study/schools">Look up the campus listings</Link>
          <a href={PRODUCT.dataBase + 'study/match-report.json'}>Download the matching report (JSON)</a><Link to="/sources">Sources and methods</Link></p>
      </section>
    </>}
  </div>;
}
