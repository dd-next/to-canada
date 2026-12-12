import { useMemo } from 'react';
import { PROVINCES } from '../lib/places';
import type { GeoRef, MetricDef, Observation, Place, ProvinceCode } from '../types/contract';
import { index, useCore, type CoreData } from './core';
import municipalities from './municipalities.json';
import principalCounts from './principal-populations.json';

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
      principalCsd: csd, economicRegions: [],
      province: { level: 'province', id: pr, name: provinceName, vintage: '2021', dguid: '2021A0002' + pr },
    },
    population: { value: population, period: '2021', geo: csd, sourceId },
  };
  return [id, place];
}));

// Keep the directory separate from tools that require a precomputed wage, rent or cost matrix.
export function withMunicipalities(core: CoreData) {
  const places = [...core.places, ...municipalPlaces.values()];
  const counts: Record<string, number> = principalCounts;
  const observations: Observation[] = [];
  for (const place of places) {
    const geo = place.geo.principalCsd;
    if (!geo) continue;
    const value = municipalPlaces.get(place.id)?.population?.value ?? counts[geo.id];
    if (value != null) observations.push({
      placeId: place.id, metricId: municipalPopulation.id, value, period: '2021', geo, sourceId,
    });
  }
  return index(core.manifest, places, [...core.metrics, municipalPopulation], [...core.observations, ...observations], core.sources);
}

export function useExplorer() {
  const core = useCore();
  return useMemo(() => withMunicipalities(core), [core]);
}
