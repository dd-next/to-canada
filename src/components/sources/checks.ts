import type { GeoLevel, SourceCheck, SourceRecord } from '../../types/contract';

export interface Citation {
  url: string;
  checkedAt: string;
  status: 'baseline' | 'changed' | 'unchanged' | 'unavailable';
  error?: string;
  lastGood?: { url: string; checkedAt: string } | null;
}

export const checkLabels: Record<SourceCheck['status'], string> = {
  current: 'No newer release found',
  newer_available: 'New release available',
  static: 'Fixed reference vintage',
  unknown: 'Could not verify release',
  failed: 'Source check failed',
  manual_update_required: 'Manual review required',
};

export const citationLabels: Record<Citation['status'], string> = {
  baseline: 'First readable copy',
  changed: 'Content changed',
  unchanged: 'Content unchanged',
  unavailable: 'Could not read citation',
};

const geoLabels: Record<GeoLevel, string> = {
  country: 'Canada', province: 'Province or territory', economic_region: 'Economic region',
  cma: 'CMA', ca: 'Census agglomeration', cma_part: 'Provincial part of a CMA', csd: 'Census subdivision',
  mbm_region: 'Market Basket Measure region', station: 'Weather station', community: 'Program community',
};

export function geography(id: string, levels?: Set<GeoLevel>) {
  if (levels?.size) return [...levels].map(level => geoLabels[level]).join(' · ');
  if (id.startsWith('halifax-')) return 'Halifax Regional Municipality · 2021 census tracts';
  if (id.startsWith('victoria-')) return 'City of Victoria · comparison areas';
  if (/^(ottawa|quebec-city|vancouver|winnipeg|edmonton|calgary|toronto)-/.test(id)) return 'Municipal neighbourhoods or local areas';
  if (id.startsWith('comm-')) return 'Program community';
  if ((id.startsWith('reg-') && id !== 'reg-cicic-dop' && !id.startsWith('reg-eng-canada-')) || id.startsWith('prog-')) return 'Provincial or territorial jurisdiction';
  if (id.startsWith('jobbank-') || id === 'statcan-14-10-0444-01') return 'Economic region · province or territory · Canada';
  if (id === 'statcan-11-10-0104-01') return 'Market Basket Measure region';
  if (id === 'statcan-98-10-0447-01' || id.startsWith('statcan-37-10-') || id === 'ircc-study-permits-province') return 'Canada · province or territory';
  if (id.startsWith('study-') || id === 'ircc-dli-institution-types') return 'Institution or campus';
  if (id === 'statcan-cbf-2021' || id === 'statcan-98-10-0003-01' || id === 'nrcan-cgn-study') return 'Canadian geographic reference';
  if (id === 'ircc-study-quebec-referral') return 'Quebec';
  return 'Canada';
}

export function automation(source: SourceRecord, check?: SourceCheck) {
  const id = source.id;
  if (!check) return 'No check record';
  if (/^statcan-(98-10-|cip-)/.test(id)) return 'Fixed edition · weekly check';
  if (check.status === 'static') return 'Fixed edition';
  if (check.status === 'manual_update_required') return 'Manual review';
  if (/^(victoria|winnipeg|halifax)-/.test(id)) return 'Weekly municipal import';
  if (/^(ottawa|quebec-city|vancouver|edmonton|calgary|toronto)-/.test(id)) return 'Weekly release check';
  if (id.startsWith('study-')) return 'Weekly evidence check';
  return 'Weekly import';
}
