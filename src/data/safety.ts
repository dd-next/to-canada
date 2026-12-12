import type { FreshnessEntry, MetricDef, Observation, Place, SourceCheck, SourceRecord } from '../types/contract';
import snapshot from './crime-severity.json';

export interface SafetySeries {
  name: string;
  /** One row per year, in overall / violent / non-violent order. */
  points: (number | null)[][];
  /** StatCan's published one-year changes in the same order, in percent. */
  change: (number | null)[];
}

export const safetyCoverage = {
  metros: Object.keys(snapshot.metroByCsd).length,
  services: Object.keys(snapshot.serviceByCsd).length,
};
export const safetyYears = snapshot.years;
export const safetyYear = safetyYears.at(-1)!;
const mainTable = '35100026';
const areas: Record<string, SafetySeries | undefined> = snapshot.areas;
const metroByCsd: Record<string, string | undefined> = snapshot.metroByCsd;
const serviceByCsd: Record<string, string | undefined> = snapshot.serviceByCsd;
export const national = snapshot.areas['2021A000011124'];
export const safetyTableId = (pid: string) => `35-10-${pid.slice(-4)}-01`;
export const safetySourceId = (pid = mainTable) => 'statcan-' + safetyTableId(pid);
const referencePeriod = safetyYears[0] + '–' + safetyYear;
export const safetySources: SourceRecord[] = Object.entries(snapshot.tables).map(([pid, table]) => ({
  id: safetySourceId(pid), title: table.title, publisher: 'Statistics Canada', tableId: safetyTableId(pid),
  url: `https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=${pid}01`,
  downloadUrl: `https://www150.statcan.gc.ca/n1/tbl/csv/${pid}-eng.zip`,
  referencePeriod, releaseDate: table.released, retrievedAt: table.retrieved,
  licence: 'Statistics Canada Open Licence',
  transformations: [
    'Read the three all-age indices and published annual percentage changes from the Uniform Crime Reporting Survey.',
    pid === mainTable
      ? 'Match policing metropolitan areas by identifier. Compare Canada, the provinces and territories separately.'
      : 'Select reviewed police service identifiers for profile context only. Omit observations before a documented boundary break.',
  ],
  notes: [
    'Police records reflect reporting practices, resident population and visitor traffic. Service and census boundaries can differ.',
    'Automatic check against the release catalogue and CSV files. New geographic caveats require review.',
  ],
}));

export const safetyChecks: SourceCheck[] = safetySources.map(s => ({
  sourceId: s.id, title: s.title, status: 'current', ourPeriod: String(safetyYear), latestPeriod: String(safetyYear),
  latestRelease: s.releaseDate!, checkedAt: snapshot.checked, lastSuccessfulCheckAt: snapshot.checked,
  note: 'Verified the annual edition, geography codes, footnotes and data cells across nine tables.',
}));
export const safetyFreshness: FreshnessEntry = {
  id: 'crime-severity', label: 'Police-reported crime severity', short: 'Crime severity',
  latestPeriod: String(safetyYear), periodType: 'year', sourceId: safetySourceId(),
  releaseDate: snapshot.tables[mainTable].released, retrievedAt: snapshot.tables[mainTable].retrieved,
};

export const safetyIndices = [
  { id: 'csi', name: 'Crime Severity Index', short: 'CSI', option: 'Overall' },
  { id: 'violent_csi', name: 'Violent Crime Severity Index', short: 'Violent CSI', option: 'Violent' },
  { id: 'nonviolent_csi', name: 'Non-violent Crime Severity Index', short: 'Non-violent CSI', option: 'Non-violent' },
];

export function policingMetroId(place: Place) {
  const csd = place.geo.principalCsd?.id;
  if (!csd || !csd.startsWith(place.geo.province.id)) return undefined;
  const dguid = metroByCsd[csd];
  if (place.geo.cma && (place.geo.cma.level !== 'cma' || dguid?.slice(-3) !== place.geo.cma.id)) return undefined;
  return dguid;
}

export function safetyServiceId(place: Place) {
  const csd = place.geo.principalCsd?.id;
  return csd?.startsWith(place.geo.province.id) ? serviceByCsd[csd] : undefined;
}

const metroName = (area: SafetySeries) => area.name.split(',')[0] + ' policing CMA';

export function safetyRegions(place: Place) {
  const metro = policingMetroId(place);
  const part = metro === '2021A0035505' && place.geo.cmaPart ? '2021A0035' + place.geo.cmaPart.id : undefined;
  const province = '2021A0002' + place.geo.province.id;
  return {
    metro: metro && areas[metro] ? { dguid: metro, data: areas[metro], label: metroName(areas[metro]) } : null,
    part: part && areas[part] ? { dguid: part, data: areas[part], label: areas[part].name.split(' [')[0] + ' of the policing CMA' } : null,
    province: { dguid: province, data: areas[province]!, label: place.geo.province.name + ' · ' + (Number(place.geo.province.id) >= 60 ? 'territory' : 'province') },
  };
}

/** Keep the published figures visible, outside comparison scales and Finder criteria. */
export function undercount(dguid: string) {
  if (['2021A003535521', '2021A002535151'].includes(dguid))
    return 'Kingston Police may have undercounted incidents from November 2024 through February 2025.';
  if (['2021A003513310', '2021A002513027'].includes(dguid))
    return 'A records system change may have reduced reports of some offences in Saint John in 2024 and 2025.';
  return null;
}

export function finderSafety(place: Place) {
  const { metro } = safetyRegions(place);
  if (!metro || undercount(metro.dguid)) return null;
  const [overall, violent, nonViolent] = metro.data.points.at(-1)!;
  const canada = national.points.at(-1)![0];
  if (overall == null || violent == null || nonViolent == null || canada == null) return null;
  return { area: metro.label, year: safetyYear, overall, violent, nonViolent, canada };
}

const measures = [...safetyIndices, { id: 'csi_change', name: 'Annual change in Crime Severity Index', short: 'CSI change' }];
const levels = ['metro', 'province'] as const;

export const safetyMetrics: MetricDef[] = levels.flatMap(level =>
  measures.map(({ id, name, short }, i): MetricDef => {
    const isChange = id === 'csi_change';
    const area = level === 'metro' ? 'policing CMA' : 'province or territory';
    const benchmark = isChange ? national.change[0].toFixed(2) + '%' : national.points.at(-1)![i].toFixed(2);
    return {
      id: id + '_' + level, label: name + ' by ' + area, shortLabel: short + ' · ' + (level === 'metro' ? 'policing CMA' : 'province/territory'),
      category: 'safety', higherIs: 'neutral', unit: isChange ? 'percent' : 'index', decimals: 2,
      geoLevel: level === 'metro' ? 'policing_cma' : 'province', periodType: 'year', sourceIds: [safetySourceId()], mapLayer: true,
      description: name + ' by ' + area + '. Canada in ' + safetyYear + ' was ' + benchmark + '. Police reports cannot establish personal safety.',
      basis: 'Canada ' + safetyYear + ' · ' + benchmark,
      comparabilityNote: 'Reporting practices, tourism and population size affect these indices. They cannot establish neighbourhood safety.',
    };
  }),
);

export function safetyObservations(places: Place[]): Observation[] {
  const observations: Observation[] = [];
  for (const place of places) {
    const regions = safetyRegions(place);
    for (const level of levels) {
      const area = regions[level];
      if (!area?.data) continue;
      const metro = level === 'metro';
      const warning = undercount(area.dguid);
      measures.forEach(({ id }, i) => {
        const value = id === 'csi_change' ? area.data.change[0] : area.data.points.at(-1)![i];
        observations.push({
          placeId: place.id, metricId: id + '_' + level, value, sourceId: safetySourceId(), period: String(safetyYear),
          geo: { level: metro ? 'policing_cma' : 'province', id: area.dguid.slice(9), dguid: area.dguid,
            name: metro ? area.label : place.geo.province.name, vintage: '2021' },
          flags: [metro ? 'regional_value' : 'provincial_value', ...(warning ? ['use_with_caution' as const] : []),
            ...(value == null ? ['not_available' as const] : [])],
          note: warning ?? undefined,
        });
      });
    }
  }
  return observations;
}
