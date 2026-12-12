import type { Neighbourhood, NeighbourhoodBundle } from '../../types/neighbourhoods';

export function hasProfile(n: Neighbourhood) {
  return Object.values(n.metrics).some(m => m.value != null) || !!n.description?.sections.length || !!n.amenities?.length;
}

export function mapLayers(bundle: NeighbourhoodBundle) {
  const preferred = ['parkland', 'livingAlone', 'renters', 'apartments', 'lowRiseApartments', 'rail', 'parks', 'busStops', 'tramStops', 'population'];
  const keys = new Set([...preferred, ...Object.keys(bundle.definitions)]);
  return [...keys].filter(key => bundle.definitions[key] && bundle.neighbourhoods.some(n => n.metrics[key]?.value != null));
}

export function mapLabel(bundle: NeighbourhoodBundle, key: string) {
  const { label, period } = bundle.definitions[key];
  return key === 'tenantShelter' ? `${period} · ${label} (existing tenants)` : `${label} · ${period}`;
}

export function censusFlagged(n: Neighbourhood) {
  return ['incomplete_enumeration_flag', 'short_form_data_quality_flag', 'long_form_data_quality_flag', 'long_form_income_data_quality', 'dataQualityFlag']
    .some(key => n.quality?.[key] != null && Number(n.quality[key]) !== 0);
}

const normalise = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[\p{Punctuation}\p{Symbol}]+/gu, ' ').replace(/\s+/g, ' ').trim();
const collator = new Intl.Collator('en-CA', { numeric: true });

export function directoryRows(bundle: NeighbourhoodBundle, query: string) {
  const term = normalise(query);
  // Some publishers (e.g. Québec City) list areas by code. Keep the original geometry order intact.
  return bundle.neighbourhoods.filter(n => normalise(n.name).includes(term))
    .sort((a, b) => collator.compare(a.name, b.name));
}
