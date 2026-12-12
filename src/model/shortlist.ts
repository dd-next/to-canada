import type { CoreData } from '../data/core';
import type { Place, Observation } from '../types/contract';
import { cityRankingReason } from '../lib/comparability';

export const orders = {
  renter_cost_burden: 'Renters spending 30%+ on shelter',
  owner_cost_burden: 'Owners spending 30%+ on shelter',
  shelter_cost_burden: 'Households spending 30%+ on shelter',
  core_housing_need: 'Core housing need',
  municipal_transit_share: 'Commuters using public transit',
};
export type Order = keyof typeof orders;
export interface AreaContext {
  care: { name: string; period: string; provider: number | null; caution: boolean } | null;
  safety: { area: string; year: number; overall: number; canada: number } | null;
}
export const allAreas = { provider: 0, csi: false, school: false, province: '' };
export type Conditions = typeof allAreas;

function usable(o: Observation | undefined): o is Observation & { value: number } {
  return !!o && Number.isFinite(o.value) && !o.flags?.some(f =>
    ['too_unreliable', 'suppressed', 'not_available', 'partial_coverage'].includes(f));
}

export function municipalValue(core: CoreData, place: Place, id: Order | 'household_income_after_tax') {
  const o = core.obsIndex.get(place.id)?.get(id);
  const metric = core.metricById.get(id);
  const income = id === 'household_income_after_tax';
  if (!usable(o) || !metric || metric.geoLevel !== 'csd' || o.geo.level !== 'csd'
      || o.period !== (income ? '2020' : '2021') || metric.unit !== (income ? 'CAD_year' : 'percent')
      || !metric.sourceIds.includes(o.sourceId) || cityRankingReason(o, place, metric)) return null;
  return o;
}

export function evidence(core: CoreData, place: Place, area: AreaContext, filters: Conditions) {
  const { care, safety } = area;
  const school = core.obsIndex.get(place.id)?.get('study_dli_pgwp_count');
  const available = usable(school) && school.sourceId === 'ircc-dli' && school.value > 0
    && !cityRankingReason(school, place) ? school : null;
  const reasons = [];
  if (filters.province && place.province !== filters.province) reasons.push('Outside the selected province or territory');
  if (filters.provider) {
    if (!care || care.provider === null || !Number.isFinite(care.provider)) reasons.push('No comparable health region estimate');
    else if (care.provider < filters.provider) reasons.push('Regional provider access below your minimum');
  }
  if (filters.csi) {
    if (!safety || !Number.isFinite(safety.overall) || !Number.isFinite(safety.canada)) reasons.push('No comparable policing CMA');
    else if (safety.overall > safety.canada) reasons.push('Policing CMA index above the national index');
  }
  if (filters.school && !available) reasons.push('No confirmed campus match with a PGWP listing');
  return { ...area, school: available, reason: reasons.join(' · ') || null };
}

// Sort one published measure directly. Never switch the denominator or impute a low
// burden when a city has no current rental listing or its census estimate is withheld.
export function compareMunicipalities(core: CoreData, order: Order) {
  const direction = order === 'municipal_transit_share' ? -1 : 1;
  return core.places.map(place => {
    const value = municipalValue(core, place, order);
    const income = municipalValue(core, place, 'household_income_after_tax');
    return { place, value, income, reason: value ? null : 'Missing comparable Census measure' };
  }).sort((a, b) => {
    if (!a.value || !b.value) return Number(!!b.value) - Number(!!a.value);
    return direction * (a.value.value - b.value.value) || a.place.name.localeCompare(b.place.name, 'en');
  });
}
