import type { GeoRef, MetricDef, Observation, Place, SourceRecord } from '../types/contract';
import type { CoreData } from './core';
import planning from './planning-geography.json';
import baskets from './municipal-baskets.json';

const { economicRegions, transit } = planning;
const transitSource = 'statcan-csd-commuting';
const basketSource = 'statcan-11-10-0066-01';
export const planningSources: SourceRecord[] = [{
  id: transitSource, title: '2021 Census Profile · Main mode of commuting by municipality',
  publisher: 'Statistics Canada', tableId: '98-316-X2021001',
  url: 'https://www12.statcan.gc.ca/census-recensement/2021/dp-pd/prof/index.cfm?Lang=E',
  downloadUrl: transit.url + '/A5.2021A00053520005.1.2603+2607.1?format=csv',
  referencePeriod: transit.referencePeriod, releaseDate: transit.releaseDate, retrievedAt: transit.retrievedAt,
  licence: 'Statistics Canada Open Licence', status: 'ok',
  transformations: ['For each principal census subdivision, divide public transit commuters by all commuters with a usual place of work or no fixed workplace address. Census Profile SDMX 1.3 characteristics 2607 and 2603.'],
  notes: ['2021 Census, employed people aged 15 and over, 25% sample. Counts are randomly rounded. Pandemic conditions affected travel. Fixed edition.'],
}];

export function economicRegion(csd: string): GeoRef[] {
  const id = economicRegions.byCsd[csd as keyof typeof economicRegions.byCsd];
  const name = economicRegions.names[id as keyof typeof economicRegions.names];
  if (!id || !name || !id.startsWith(csd.slice(0, 2))) return [];
  return [{ level: 'economic_region', id, name, vintage: '2021', dguid: '2021S0500' + id }];
}

export const municipalTransit: MetricDef = {
  id: 'municipal_transit_share', label: 'Commuters using public transit · municipality', shortLabel: 'Municipal transit use',
  category: 'people', unit: 'percent', decimals: 1, higherIs: 'neutral',
  description: '2021 Census share of commuters aged 15+ using public transit in the principal municipality. Work at home is excluded. Pandemic conditions affected travel.',
  basis: 'Main mode of commuting, principal municipality (CSD), 25% sample. Transit use does not measure service frequency.',
  geoLevel: 'csd', periodType: 'census', sourceIds: [transitSource], mapLayer: true,
};

export function municipalCommute(place: Place): Observation[] {
  const geo = place.geo.principalCsd;
  if (!geo) return [];
  const counts = transit.counts[geo.id as keyof typeof transit.counts];
  if (!counts || !counts[1]) return [];
  const [riders, commuters] = counts;
  return [{
    placeId: place.id, metricId: municipalTransit.id, geo, value: 100 * riders / commuters,
    period: transit.referencePeriod, sourceId: transitSource, flags: ['rounded'],
    note: riders.toLocaleString('en-CA') + ' of ' + commuters.toLocaleString('en-CA') + ' commuters in ' + geo.name,
  }];
}

export function basketArea(code: string) {
  return baskets.byCsd[code as keyof typeof baskets.byCsd]?.area;
}

// Keep regional benchmarks out of local comparisons. The current core release must agree
// before a second, independently refreshed file can supply a budget input.
export function regionalBasket(core: CoreData, place: Place): Observation[] {
  const source = core.sourceById.get(basketSource);
  if (source?.releaseDate !== baskets.releaseDate || !source.referencePeriod?.startsWith(baskets.referencePeriod)) return [];
  const code = place.geo.principalCsd?.id;
  const link = code && baskets.byCsd[code as keyof typeof baskets.byCsd];
  if (!link) return [];
  const group = baskets.regions[link.region as keyof typeof baskets.regions];
  const geo: GeoRef = { level: 'mbm_region', id: link.region, name: group.name, vintage: 'MBM 2023 base' };
  const area = link.area.startsWith('2021S0503') ? 'CMA' : 'CA';
  return Object.entries(group.values).map(([key, value]): Observation => ({
    placeId: place.id, metricId: 'cost_mbm_' + key, geo, value, sourceId: basketSource,
    flags: ['regional_value'], period: baskets.referencePeriod, referenceHouseholdSize: baskets.referenceHouseholdSize,
    methodology: 'MBM 2023 base; Current dollars; reference household 4',
    note: group.name + ' · ' + area + ' ' + link.area.slice(-3) + ' had ' + link.population.toLocaleString('en-CA') + ' residents in the 2021 Census. Regional benchmark in current dollars.',
  })).filter(o => core.metricById.get(o.metricId)?.sourceIds.includes(basketSource));
}
