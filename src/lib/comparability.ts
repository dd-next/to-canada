import type { MetricDef, Observation, Place } from '../types/contract';
import { policingMetroId } from '../data/safety';

/**
 * Eligibility for a city ranking. Context values remain visible outside it.
 * A layer that is regional by design (the metric's own geoLevel is economic_region, e.g. the Job Vacancy and Wage
 * Survey) compares places by the economic region each one sits in: its regional values are ranked, flagged
 * regional_value, and places that share a region share a value.
 */
export function cityRankingReason(o: Observation, place: Place, metric?: Pick<MetricDef, 'geoLevel' | 'category'>): string | null {
  if (o.flags?.includes('partial_coverage')) return 'Wide or open school-location range; shown outside the city ranking';
  // A station or province can be compared only on its own dedicated layer.
  // A proxy on a city-level layer must still stay out of the ranking.
  if (metric?.geoLevel === 'policing_cma') {
    const expected = policingMetroId(place);
    if (!expected || o.geo.level !== 'policing_cma' || o.geo.dguid !== expected || o.geo.id !== expected.slice(9))
      return 'Different policing CMA';
    return o.flags?.includes('use_with_caution') ? o.note ?? 'Possible undercount' : null;
  }
  if (metric?.geoLevel === 'station') {
    return o.geo.level === 'station' && place.climateStation?.climateId === o.geo.id
      ? null : 'Different climate station';
  }
  if (metric?.geoLevel === 'province') {
    return o.geo.level === 'province' && place.geo.province.id === o.geo.id
      ? null : 'Different province or territory';
  }
  if (metric?.geoLevel === 'health_region') {
    if (o.geo.level !== 'health_region' || !place.geo.healthRegions?.includes(o.geo.id))
      return 'Different service area. Shown as context only.';
    if (o.flags?.includes('incomplete_reporting')) return 'Partial hospital coverage.';
    return null;
  }
  const er = place.geo.economicRegions[0];
  if (metric?.geoLevel === 'economic_region') {
    return o.geo.level === 'economic_region' && er && String(o.geo.id) === String(er.id) ? null : 'Different geographic coverage — shown as context, not ranked as a city value';
  }
  if (o.flags?.some((f) => ['regional_value', 'provincial_value', 'national_value', 'station_proxy', 'cma_wide'].includes(f)))
    return 'Broader area or station proxy — shown as context, not ranked as a city value';
  // Study publishes municipal observations alongside metro data. comparisonKey keeps their ranks separate.
  if (metric?.geoLevel === 'cma' && o.geo.level === 'csd' && metric.category !== 'study')
    return 'Municipal survey area outside the metropolitan comparison';
  const expected = { cma: place.geo.cma, ca: place.geo.cma, cma_part: place.geo.cmaPart, csd: place.geo.principalCsd };
  const local = expected[o.geo.level as keyof typeof expected];
  if (!local || local.level !== o.geo.level || local.id !== o.geo.id)
    return 'Different geographic coverage — shown as context, not ranked as a city value';
  return null;
}

/** Values only share a scale/rank when their measurement contracts match. */
export function comparisonKey(metric: MetricDef, o: Observation): string {
  return JSON.stringify([o.geo.level, metric.unit, o.sourceId, o.methodology ?? metric.basis ?? '',
    metric.seasonalAdjustment ?? '', metric.priceBasis ?? '', metric.priceBaseYear ?? '', o.referenceHouseholdSize ?? null]);
}
