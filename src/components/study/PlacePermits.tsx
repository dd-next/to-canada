import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChartRenderer } from '../../charts/ChartRenderer';
import { useCore } from '../../data/core';
import { useJSON } from '../../data/useJSON';
import { formatNumber, formatPeriod, isTerritory } from '../../lib/format';
import { provinceName } from '../../lib/places';
import { useSearchParamState } from '../../lib/state';
import type { ChartSpec, Flag, Place } from '../../types/contract';
import type { PermitCount, PermitRange, PlacePermitFlow, StudyPermits } from '../../types/study';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Select } from '../ui/Select';
import { SourceNote } from '../ui/SourceNote';

const windowUnavailable: Flag[] = ['not_available'];

export function permitRange(value: PermitRange | null | undefined, decimals = 0, suffix = '') {
  if (!value || (value.low === null && value.high === null)) return 'Unavailable';
  const number = (n: number) => formatNumber(n, decimals) + suffix;
  if (value.low === null) return 'Up to ' + number(value.high!);
  if (value.high === null) return 'At least ' + number(value.low);
  return value.low === value.high ? number(value.low) : number(value.low) + ' to ' + number(value.high);
}

function downloadSeries(name: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows.map(row => row.map(value => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Rehydrate the point dictionary for the selected municipality only. */
export function schoolFlow(data: StudyPermits, id: string): PlacePermitFlow | undefined {
  const packed = data.municipal;
  const local = packed?.byPlace[id];
  if (!packed || !local) return data.byPlace[id];
  return {
    ...local,
    monthly: local.monthly.map(i => packed.points[i]!),
    rolling12: local.rolling12.map(i => packed.points[i]),
  };
}

export function PlacePermitDetail({ place, data }: { place: Place; data: StudyPermits }) {
  const { sourceById } = useCore();
  const [period, setPeriod] = useSearchParamState('permitSeries', 'rolling12');
  const flow = useMemo(() => schoolFlow(data, place.id), [data, place.id]);
  const view = !flow?.includedSchools ? 'province' : period === 'monthly' || period === 'province' ? period : 'rolling12';
  const province = data.byProvince[place.province];
  const current = flow?.rolling12.at(-1);
  const previous = flow?.rolling12.at(-13);
  const sourceId = view === 'province' ? province?.sourceId ?? 'ircc-study-permits-province' : data.sourceId;
  const sourceUrl = sourceById.get(sourceId)?.downloadUrl ?? sourceById.get(sourceId)?.url;
  const counts: (PermitCount | null)[] = view === 'province' ? province?.monthly ?? [] : flow?.[view] ?? [];
  const territory = isTerritory(place.geo.province);
  const jurisdiction = territory ? 'Territory' : 'Province';
  const scope = territory ? 'Territorial' : 'Provincial';
  const series = view === 'province' ? jurisdiction.toLowerCase() : view;
  const geography = view === 'province' ? provinceName(place.province) + ', ' + series + ' of intended destination' : place.statLabel;
  const directoryNote = 'Historical months use the campus locations in the IRCC directory dated ' + data.directoryDate +
    '. A school may have opened, moved or closed a campus during the series. Students may live elsewhere.';
  const dataNote = view === 'province'
    ? 'IRCC groups post-secondary permit holders by province or territory of intended destination. Rounded and preliminary.'
    : 'Post-secondary permits taking effect at matched schools. Includes renewals. Rounded and preliminary. ' + directoryNote;
  const spec = useMemo<ChartSpec>(() => ({
    id: 'study-permit-trend-' + place.id, type: 'line', unit: 'count',
    title: view === 'province' ? scope + ' monthly permit holders' : view === 'monthly' ? 'Monthly study permit flows' : 'Study permit flows over 12 months',
    subtitle: geography + ' · ' + formatPeriod(data.months[0]) + ' to ' + formatPeriod(data.latestMonth),
    series: (['low', 'high'] as const).map(endpoint => ({
      id: endpoint, label: endpoint === 'low' ? 'Lower bound' : 'Upper bound',
      points: data.months.map((month, i) => {
        const count = counts[i];
        return { x: month, y: count?.[endpoint] ?? null, f: count?.flags ?? windowUnavailable,
          label: !count && view === 'rolling12' && i < 11 ? 'Requires twelve published months' : undefined };
      }),
    })),
    annotations: data.annotations, sourceIds: view === 'province' ? [sourceId] : [sourceId, 'ircc-dli'], dataNote,
    notes: view === 'province' ? dataNote : 'The lower line includes only schools assigned wholly to this area. The upper line also includes their possible suppressed counts and the full flow at shared schools.',
  }), [place.id, view, scope, geography, data, counts, sourceId, dataNote]);

  if (!flow) return <EmptyState title="No school-location series for this place" />;
  const csv = () => downloadSeries(place.id + '-study-permits-' + series + '.csv', [
    ['period', 'series', 'geography', 'lower_bound', 'upper_bound', 'suppressed_cells', 'missing_cells', 'quality_flags', 'source_id', 'official_workbook',
      'campus_directory_date', 'measurement', 'dated_policy_sources'],
    ...data.months.map((month, i) => [month, series, geography, counts[i]?.low, counts[i]?.high, counts[i]?.suppressedCells,
      counts[i]?.missingCells, (counts[i]?.flags ?? windowUnavailable).join(' | '), sourceId, sourceUrl, view === 'province' ? null : data.directoryDate, dataNote,
      data.annotations.filter(a => a.date.startsWith(month)).map(a => a.date + ' ' + a.url).join(' | ')]),
  ]);
  return <div className="study-permits">
    <h3 className="h3">Study permits in {place.name}</h3>
    <p className="study-note">IRCC counts holders whose post-secondary study permits took effect at matched schools in {place.statLabel}, including renewals. A person can appear in more than one month or at more than one school. IRCC rounds the preliminary counts to five.</p>
    {!flow.includedSchools && <p className="study-note">No school in the permit workbook could be assigned to this place. Its permit count and rate are unavailable.</p>}
    {!!flow.includedSchools && <>
    <p className="study-version">{formatPeriod(data.months.at(-12))} to {formatPeriod(data.latestMonth)} · {flow.wideRange ? 'Partial coverage · Wide or open range' : 'Latest 12 published months'}</p>
    <dl className="study-kpis">
      <div><dt>Permits taking effect</dt><dd>{permitRange(current)}
        {previous && !!flow.includedSchools && <small>Previous 12 months · {formatPeriod(data.months.at(-24))} to {formatPeriod(data.months.at(-13))} · {permitRange(previous)}</small>}</dd></div>
      <div><dt>Per 1,000 residents</dt><dd>{permitRange(flow.per1000, 2)}
        <small>{flow.population?.value != null ? formatNumber(flow.population.value) + ' residents · ' + formatPeriod(flow.population.period) : 'Population estimate unavailable for this geography'}</small></dd></div>
      <div><dt>Change from calendar 2023</dt><dd>{permitRange(flow.change, 1, '%')}
        <small>Sum of 12 months compared with IRCC’s separate annual count for 2023 · {permitRange(flow.annual['2023'])}</small></dd></div>
    </dl>
    <p className="study-note">{directoryNote} {!!flow.includedSchools && current && <>{formatNumber(current.suppressedCells)} suppressed cells in the latest range. Each can contribute zero to five.</>}</p>
    </>}
    {!flow.includedSchools && <p className="study-note">The chart below covers {provinceName(place.province)} by intended destination. It cannot identify where a student lives.</p>}
    {counts.some(point => point?.low != null || point?.high != null) ? <ChartRenderer spec={spec} linkPlaces={false} controls={!!flow.includedSchools && <Select label="Time series" value={view} onChange={setPeriod}
      options={[{ value: 'rolling12', label: 'Place · Rolling 12 months' }, { value: 'monthly', label: 'Place · Monthly' },
        { value: 'province', label: jurisdiction + ' · Monthly intended destination' }]} />}
      footer={<Button size="sm" variant="ghost" onClick={csv}>Download chart data (CSV)</Button>} /> : <p>No published permit series for this selection.</p>}
    {province && <p className="study-note">{scope} context · {provinceName(place.province)} recorded {permitRange(province.monthly.at(-1))} post-secondary permit holders by intended destination in {formatPeriod(data.latestMonth)}.</p>}
    {!!flow.includedSchools && <details className="study-group"><summary>Schools with campuses in several areas ({flow.multiCampus.length})</summary>
      <p className="study-note">Each total covers the whole institution over the latest 12 months. IRCC does not publish a campus split. The same school can contribute to more than one place’s upper bound.</p>
      {flow.multiCampus.length ? <ul className="study-campus-flows">{flow.multiCampus.map(s => <li key={s.dliNumber}>
        <Link to={'/study/schools?q=' + encodeURIComponent(s.dliNumber)}>{s.name}</Link> · {permitRange(s)}<small>{s.cities.join(', ')}</small></li>)}</ul>
        : <p>No matched shared school contributes to this range.</p>}
    </details>}
    <SourceNote sourceId={[data.sourceId, 'ircc-dli', ...(province ? [province.sourceId] : []), ...(flow.population?.sourceId ? [flow.population.sourceId] : [])]} period={data.latestMonth} />
  </div>;
}

export default function PlacePermits({ place }: { place: Place }) {
  const feed = useJSON<StudyPermits>('study/permits.json');
  if (feed.loading) return <p role="status">Loading permit flows…</p>;
  if (feed.error || !feed.data) return <EmptyState title="Study permit series could not be loaded">Reload the page to try again.</EmptyState>;
  return <PlacePermitDetail data={feed.data} place={place} />;
}
