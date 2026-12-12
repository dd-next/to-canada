import type { Flag, MetricDef, Observation, Place } from '../types/contract';
import snapshot from './regional-health.json';

type Interval = { value: number; low: number; high: number };
export type SurveyCell = (Interval & { caution: boolean }) | { value: null; reason: string };
type Area = {
  name: string;
  provider?: SurveyCell;
  nextDay?: SurveyCell;
  emergency?: { p90: number | null; partial: boolean };
  physicians?: number | null;
};
type Crosswalk = { region: string[]; bc?: string[]; alberta?: string[] };
type Historic = Record<string, Interval & { name: string }>;
const regions: Record<string, Area> = snapshot.areas;
const byCsd: Record<string, Crosswalk> = snapshot.byCsd;
const hospitals: Record<string, number> = snapshot.hospitals;
const family: Historic = snapshot.family;
const regular: Historic = snapshot.regular;

export function healthContext(place: Place) {
  const pr = place.geo.province.id;
  const csd = place.geo.principalCsd?.id ?? '';
  const link = csd.startsWith(pr) ? byCsd[csd] : undefined;
  const territory = ['60', '61', '62'].includes(pr);
  const area = (ids?: string[]) => ids?.length === 1 ? { id: ids[0], ...regions[ids[0]] } : null;
  const service = area(link?.region);
  // The survey retained Alberta's five zones. Supply uses the seven corridors and BC delivery areas.
  const survey = area(link?.alberta ?? link?.region);
  const supply = area(link?.bc ?? link?.region);
  const cma = place.geo.cma;
  const historicalId = territory ? '2016A0002' + pr
    : place.geo.cmaPart ? '2011S0505' + place.geo.cmaPart.id
    : cma?.level === 'cma' ? '2016S0503' + pr + cma.id : '';
  return {
    survey, supply, service, territory,
    split: link && link.region.length > 1 ? link.region.map(id => regions[id].name) : [],
    hospitalRecords: hospitals[csd] ?? null,
    regular: regular[historicalId] ?? null, family: family['2016A0002' + pr] ?? null,
  };
}

// The Finder accepts only single-region estimates. A missing result must never clear a threshold.
export function regionalCare(place: Place) {
  const { survey, territory } = healthContext(place);
  if (territory || !survey?.provider) return null;
  const { value } = survey.provider;
  return {
    id: survey.id, name: survey.name, period: '2025', provider: value,
    caution: survey.provider.value !== null && survey.provider.caution,
  };
}

const common = {
  category: 'people', geoLevel: 'health_region', higherIs: 'neutral',
  periodType: 'year', mapLayer: true, decimals: 1,
} as const;
export const healthMetrics: MetricDef[] = [
  { ...common, id: 'health_primary', label: 'Primary care provider by health region',
    shortLabel: 'Primary provider · region', unit: 'percent', sourceIds: ['cihi-880'],
    description: 'Adults reporting access to a family doctor, nurse practitioner or health team. Excludes private-pay models and stand-alone locums.' },
  { ...common, id: 'health_next_day', label: 'Same-day or next-day care by health region',
    shortLabel: 'Same or next day · region', unit: 'percent', sourceIds: ['cihi-888'],
    description: 'Share seen within one day among adults who consulted a provider when sick or concerned in the previous 12 months. Excludes private-pay models.' },
  { ...common, id: 'health_family_supply', label: 'Family medicine physicians by health region',
    shortLabel: 'Family physicians · region', unit: 'per_100000', sourceIds: ['cihi-family-supply'],
    description: 'Family medicine physicians per 100,000 residents. Headcounts include emergency family medicine and do not measure open patient lists.' },
  { ...common, id: 'health_ed', label: 'Emergency department wait by health region',
    shortLabel: 'Emergency wait · region', unit: 'hours', sourceIds: ['cihi-811'], periodType: 'fiscal_year', mapLayer: false,
    description: '90th percentile to first physician assessment, from triage or registration, whichever came first. Hospital participation varies.' },
];

export function healthObservations(place: Place): Observation[] {
  const { survey, supply, service, territory } = healthContext(place);
  const rows: Observation[] = [];
  function add(metric: MetricDef, area: (Area & { id: string }) | null, value: number | null,
    extra: Flag[] = [], note?: string, interval?: SurveyCell) {
    if (!area) return;
    const wide = territory || area.id === '1100';
    const flags: Flag[] = [wide ? 'provincial_value' : 'regional_value', ...extra];
    if (value === null && !flags.includes('suppressed')) flags.push('not_available');
    rows.push({
      placeId: place.id, metricId: metric.id, value, flags, sourceId: metric.sourceIds[0], note,
      period: metric.periodType === 'fiscal_year' ? '2025/2026' : '2025',
      geo: wide ? place.geo.province : { level: 'health_region', id: area.id, name: area.name,
        vintage: area.id.startsWith('483') ? '2024' : '2025' },
      ...(interval && interval.value !== null ? { bounds: { low: interval.low, high: interval.high } } : {}),
    });
  }
  for (const [i, cell] of [survey?.provider, survey?.nextDay].entries()) {
    if (!cell) continue;
    add(healthMetrics[i], survey, cell.value, cell.value === null
      ? cell.reason === 'Suppressed' ? ['suppressed'] : []
      : cell.caution ? ['use_with_caution'] : [], undefined, cell);
  }
  if (supply) add(healthMetrics[2], supply, supply.physicians ?? null, [],
    supply.physicians === null ? 'CIHI delayed the Ontario release.' : undefined);
  const ed = service?.emergency;
  if (ed) add(healthMetrics[3], service, ed.p90, ed.p90 === null ? ['suppressed'] : ed.partial ? ['incomplete_reporting'] : [],
    ed.partial ? 'Partial hospital coverage.' : undefined);
  return rows;
}
