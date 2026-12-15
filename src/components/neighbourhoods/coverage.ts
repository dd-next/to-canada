import { extent } from 'd3-array';
import { formatDate } from '../../lib/format';
import type { Neighbourhood, NeighbourhoodBundle, NeighbourhoodDefinition } from '../../types/neighbourhoods';

// A period can include a date range or a qualifier such as "Dataset updated".
export function formatDates(text: string) {
  return text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, formatDate);
}

export function coverageSummary(bundle: NeighbourhoodBundle) {
  const census = `${bundle.definitions.population.period} Census`;
  const count = bundle.neighbourhoods.length;
  switch (bundle.placeId) {
    case 'vancouver':
      return `The ${census} figures cover Vancouver’s ${count} local planning areas and include Musqueam 2 reserve. Stanley Park is outside the map. Only rail stations within city limits are shown. Library and community centre listings may be out of date.`;
    case 'calgary':
      return `Calgary’s ${census} figures use the city’s ${bundle.boundaryVintage} community boundaries. Population counts include only people in private households. Newer communities may be missing.`;
    case 'edmonton':
      return `The map uses Edmonton’s neighbourhood names and boundaries from the ${census}. Some have changed since then.`;
    case 'halifax':
      return `The map shows ${count} populated census tracts entirely within Halifax Regional Municipality. The figures follow the boundaries used for the ${census}. Community names help you locate each tract, which can span several neighbourhoods.`;
    case 'ottawa':
      return `The map covers Ottawa and excludes Gatineau. Some areas have only partial figures from the ${census}.`;
    case 'quebec-city':
      return `The ${census} figures cover Québec City’s ${count} administrative neighbourhoods. Park counts include only school, dog and linear parks. Library counts include institutional libraries.`;
    case 'toronto':
      return `The map covers the City of Toronto. The ${census} figures describe people in private households. Subway counts exclude GO Transit and UP Express. Streetcar and bus stops are counted separately.`;
    case 'victoria':
      return `The map covers the City of Victoria. To account for boundary changes since the ${census}, it groups Downtown with Fairfield and Oaklands with Jubilee. Median tenant shelter costs are unavailable for these combined areas.`;
    case 'winnipeg':
      return `The map uses Winnipeg’s ${census} neighbourhood boundaries. It leaves out some industrial and undeveloped areas. Parks, facilities and bus stops are shown for the dates listed on each layer.`;
    default:
      return formatDates(bundle.coverageNote ?? bundle.boundaryNote);
  }
}

export function hasProfile(n: Neighbourhood) {
  return Object.values(n.metrics).some(m => m.value != null) || !!n.description?.sections.length || !!n.amenities?.length;
}

export function mapLayers(bundle: NeighbourhoodBundle) {
  // Use everyday access on tract maps and housing costs where available elsewhere.
  const preferred = ['carFree', 'tenantShelter', 'renters', 'livingAlone', 'parkland', 'apartments', 'lowRiseApartments', 'rail', 'parks', 'busStops', 'tramStops', 'population'];
  const keys = new Set([...preferred, ...Object.keys(bundle.definitions)]);
  return [...keys].filter(key => bundle.definitions[key] && bundle.neighbourhoods.some(n => n.metrics[key]?.value != null));
}

export function measureLabel(bundle: NeighbourhoodBundle, key: string) {
  const { label } = bundle.definitions[key];
  return key === 'tenantShelter' ? `${label} (existing tenants)` : label;
}

export function mapLabel(bundle: NeighbourhoodBundle, key: string) {
  return `${measureLabel(bundle, key)} · ${formatDates(bundle.definitions[key].period)}`;
}

export function mapScale(bundle: NeighbourhoodBundle, key: string) {
  // Keep the citywide scale stable while searching or viewing a single profile.
  const [low, max] = extent(bundle.neighbourhoods, n => n.metrics[key]?.value);
  if (low == null || max == null) return null;
  const min = bundle.definitions[key].unit === 'percent' ? low : 0;
  return {
    min, max,
    fill(value: number) {
      const fraction = max === min ? 0.5 : (value - min) / (max - min);
      return `color-mix(in srgb, var(--neighbourhood-ramp-light), var(--neighbourhood-ramp-dark) ${fraction * 100}%)`;
    },
  };
}

export function censusFlagged(n: Neighbourhood) {
  return ['incomplete_enumeration_flag', 'short_form_data_quality_flag', 'long_form_data_quality_flag', 'long_form_income_data_quality', 'dataQualityFlag']
    .some(key => n.quality?.[key] != null && Number(n.quality[key]) !== 0);
}

const normalise = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[\p{Punctuation}\p{Symbol}]+/gu, ' ').replace(/\s+/g, ' ').trim();
const collator = new Intl.Collator('en-CA', { numeric: true });

export function directoryRows(bundle: NeighbourhoodBundle, query: string, layer?: string, order?: string | null) {
  const term = normalise(query);
  // Some publishers (e.g. Québec City) list areas by code. Keep the original geometry order intact.
  return bundle.neighbourhoods.filter(n => normalise(n.name).includes(term)
    || n.quality?.postalPrefixes?.toLowerCase().includes(term))
    .sort((a, b) => {
      if (layer && (order === 'high' || order === 'low')) {
        const x = a.metrics[layer]?.value;
        const y = b.metrics[layer]?.value;
        if (x == null && y != null) return 1;
        if (x != null && y == null) return -1;
        if (x != null && y != null && x !== y) return order === 'high' ? y - x : x - y;
      }
      return collator.compare(a.name, b.name);
    });
}

export function format(value: number | null | undefined, definition: NeighbourhoodDefinition) {
  if (value == null) return 'Not available';
  const n = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 2 }).format(value);
  return definition.unit === 'percent' ? `${n}%` : definition.unit === 'CAD_month' ? `$${n}/mo` : n;
}

export function comparisonAreas(bundle: NeighbourhoodBundle, params: URLSearchParams) {
  const find = (id: string | null) => bundle.neighbourhoods.find(n => n.id === id && hasProfile(n));
  const first = find(params.get('areaA'));
  const second = find(params.get('areaB'));
  return [first, second === first ? undefined : second];
}
