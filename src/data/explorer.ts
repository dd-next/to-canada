import { economicRegion, municipalTransit, municipalCommute, regionalBasket } from './planning';
import { healthContext, healthMetrics, healthObservations } from './regionalCare';
import { useMemo } from 'react';
import { PROVINCES } from '../lib/places';
import type { GeoRef, MetricDef, Observation, Place, ProvinceCode } from '../types/contract';
import { index, useCore, type CoreData } from './core';
import { affordabilityMetrics, affordabilityObservations } from './affordability';
import { useJSON } from './useJSON';
import municipalities from './municipalities.json';
import rentals from './municipal-rents.json';
import principalCounts from './principal-populations.json';
import { safetyMetrics, safetyObservations } from './safety';

const sourceId = 'statcan-98-10-0002-01';
export const municipalPopulation: MetricDef = {
  id: 'municipal_population', label: 'Municipal population, 2021 Census', shortLabel: 'Municipal population',
  category: 'people', unit: 'persons', decimals: 0, higherIs: 'neutral',
  description: 'Residents of the principal census subdivision (CSD) on May 11, 2021. Metropolitan totals cover a different area.',
  basis: '2021 Census, municipal boundaries', geoLevel: 'csd', periodType: 'census',
  sourceIds: [sourceId], mapLayer: true,
};

export const municipalPlaces = new Map(municipalities.map(({ id, name, province, lat, lon, csduid, population }) => {
  const code = province as ProvinceCode;
  const { region, name: provinceName } = PROVINCES[code];
  const csd: GeoRef = { level: 'csd', id: csduid, name, vintage: '2021', dguid: '2021A0005' + csduid };
  const pr = csduid.slice(0, 2);
  const place: Place = {
    id, name, province: code, region, lat, lon, tier: 'extended', statLabel: 'Municipality · CSD ' + csduid,
    geo: {
      principalCsd: csd, economicRegions: economicRegion(csduid),
      province: { level: 'province', id: pr, name: provinceName, vintage: '2021', dguid: '2021A0002' + pr },
    },
    population: { value: population, period: '2021', geo: csd, sourceId },
  };
  return [id, place];
}));

// Only advertised prices from the same StatCan edition can seed an editable budget.
// The geographic flag also keeps CMA amounts out of municipal rankings.
function municipalAskingRents(core: CoreData): Observation[] {
  const sourceId = 'statcan-46-10-0092-01';
  const { period, released } = rentals.asking;
  if (core.sourceById.get(sourceId)?.releaseDate !== released) return [];
  const rows: Observation[] = [];
  for (const place of municipalPlaces.values()) {
    const id = place.geo.principalCsd?.id;
    const survey = id && rentals.byCsd[id as keyof typeof rentals.byCsd];
    if (!survey || !('asking' in survey) || survey.province !== place.province) continue;
    const dguid = survey.censusDguid;
    const match = /^2021S0503(\d{3})$/.exec(dguid);
    if (!match) continue;
    const geo: GeoRef = { level: 'cma', id: match[1], dguid, vintage: '2021', name: survey.centre.replace(/ CMA$/, '') };
    for (const [key, cell] of Object.entries(survey.asking)) {
      const metricId = 'rent_asking_' + key;
      if (!core.metricById.get(metricId)?.sourceIds.includes(sourceId)) continue;
      rows.push({
        placeId: place.id, metricId, value: cell.value, period, sourceId, geo,
        flags: cell.value == null ? ['cma_wide', 'not_available']
          : cell.quality === 'E' ? ['cma_wide', 'use_with_caution'] : ['cma_wide'],
      });
    }
  }
  return rows;
}

// Keep the directory separate from tools that require a precomputed wage, rent or cost matrix.
export function withMunicipalities(core: CoreData, study: Observation[] = []) {
  const places = [...core.places, ...municipalPlaces.values()].map(place => {
    const { survey, service, supply } = healthContext(place);
    const healthRegions = [...new Set([survey, service, supply].flatMap(area => area ? [area.id] : []))];
    return { ...place, geo: { ...place.geo, healthRegions } };
  });
  const counts: Record<string, number> = principalCounts;
  const observations = [...municipalAskingRents(core), ...places.flatMap(healthObservations)];
  for (const row of study) {
    const place = municipalPlaces.get(row.placeId);
    if (place && row.geo.dguid === place.geo.principalCsd?.dguid && core.metricById.get(row.metricId)?.category === 'study') {
      observations.push(row);
    }
  }
  for (const place of places) {
    const geo = place.geo.principalCsd;
    if (!geo) continue;
    observations.push(...municipalCommute(place));
    if (municipalPlaces.has(place.id)) observations.push(...regionalBasket(core, place));
    observations.push(...affordabilityObservations(place));
    const value = municipalPlaces.get(place.id)?.population?.value ?? counts[geo.id];
    if (value != null) observations.push({
      placeId: place.id, metricId: municipalPopulation.id, value, period: '2021', geo, sourceId,
    });
  }
  return index(core.manifest, places, [...core.metrics, municipalPopulation, municipalTransit, ...affordabilityMetrics, ...healthMetrics, ...safetyMetrics],
    [...core.observations, ...observations, ...safetyObservations(places)], core.sources);
}

export function useExplorer() {
  const core = useCore();
  const study = useJSON<Observation[]>(core.manifest.files['study/municipal.json'] ? 'study/municipal.json' : null);
  return useMemo(() => ({ ...withMunicipalities(core, study.data), municipalStudy: study }), [core, study]);
}
