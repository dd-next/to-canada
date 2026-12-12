import snapshot from './affordability.json';
import municipal from './municipal-housing.json';
import principal from './principal-housing.json';
import type { MetricDef, Observation, Place, SourceRecord } from '../types/contract';

export const incomeId = 'statcan-profile-csd-income';
export const housingId = 'statcan-profile-csd-housing';
export const typeId = 'statcan-98-10-0057-01';
export const renterId = 'statcan-98-10-0255-01';
export const affordabilityInsightId = 'income-after-housing';
export const burdenScope = '2021 shelter costs against positive before-tax household income in 2020. The 25% sample covers owners and tenants in private dwellings outside farms and reserves.';
export const needScope = 'Homes that need major repairs, lack bedrooms or cost too much, where suitable local rental alternatives would cost at least 30% of before-tax income. Only households with shelter costs under 100% of positive income are assessed.';
const common = {
  publisher: 'Statistics Canada', licence: 'Statistics Canada Open Licence',
  attribution: 'Adapted from Statistics Canada, 2021 Census of Population. This does not constitute an endorsement by Statistics Canada.',
};
const profile = {
  ...common, tableId: '2021 Census Profile',
  url: 'https://www12.statcan.gc.ca/census-recensement/2021/dp-pd/prof/index.cfm?Lang=E',
  retrievedAt: snapshot.retrieved.profile,
};
const fixed = (date: string) => 'Principal census subdivisions, 2021 boundaries. Fixed Census edition. Manual refresh. Last successful data check ' + date.slice(0, 10) + '.';
export const affordabilitySources: SourceRecord[] = [
  {
    ...profile, tableId: 'Census Profile · Income', id: incomeId, title: 'Census Profile by municipality · income of households, economic families and individuals',
    referencePeriod: '2020', releaseDate: '2022-07-13',
    transformations: ['Annual medians in CAD for each population, before and after income tax. Household income includes transfers.'],
    notes: [fixed(profile.retrievedAt), 'Individual medians cover recipients aged 15 and over in private households. Economic families include related people living together.'],
  },
  {
    ...profile, tableId: 'Census Profile · Housing', id: housingId, title: 'Census Profile by municipality · shelter costs, core housing need and dwelling values',
    referencePeriod: '2021 housing and 2020 income', releaseDate: '2022-09-21',
    transformations: ['Published shares from Census Profile characteristics 1453, 1466, 1470, 1471, 1477, 1478 and 1479. No averaging of tenure groups.',
      'Value-to-income divides the owner-estimated median dwelling value by median annual before-tax income of all households.'],
    notes: [fixed(profile.retrievedAt), burdenScope, needScope, 'Non-family households with a maintainer aged 15–29 attending school count as outside core need.'],
  },
  {
    ...common, id: typeId, title: 'Household income statistics by household type', tableId: '98-10-0057-01',
    url: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810005701',
    downloadUrl: 'https://www150.statcan.gc.ca/n1/tbl/csv/98100057-eng.zip',
    referencePeriod: '2020', releaseDate: '2022-07-13', retrievedAt: snapshot.retrieved['98100057'],
    transformations: ['Median total and after-tax income, all household sizes, one census family and no additional people.'],
    notes: [fixed(snapshot.retrieved['98100057']), 'Includes owners and tenants. Suppressed cells remain unavailable.'],
  },
  {
    ...common, id: renterId, title: 'Shelter-cost-to-income ratio by tenure and household type', tableId: '98-10-0255-01',
    url: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810025501',
    downloadUrl: 'https://www150.statcan.gc.ca/n1/tbl/csv/98100255-eng.zip',
    referencePeriod: '2021 housing and 2020 income', releaseDate: '2022-09-23', retrievedAt: snapshot.retrieved['98100255'],
    transformations: ['Off-reserve renters only. Divide the count at or above 30% by the sum of counts below and at or above 30%. Exclude the inapplicable category.'],
    notes: [fixed(snapshot.retrieved['98100255']), 'Rounded counts can distort small groups. First issued September 21, 2022.'],
  },
];

export const householdLabels = {
  household: 'All households', single: 'One person', multiple: 'Two or more people',
  couple: 'Couple without children', children: 'Couple with children', oneParent: 'One parent with children',
};
export type Household = keyof typeof householdLabels;
export const households = Object.keys(householdLabels) as Household[];
type IncomeGroup = Household | 'individual' | 'family';
export const renterLabels = {
  couple: householdLabels.couple, children: householdLabels.children, oneParent: householdLabels.oneParent,
  nonFamily: 'No census family',
};
export type RenterGroup = keyof typeof renterLabels;
export const renterGroups = Object.keys(renterLabels) as RenterGroup[];
type Pair = (number | null)[];
type RecordData = Record<IncomeGroup, Pair> & {
  renters: Record<RenterGroup, Pair>;
  burden: number | null;
  need: number | null;
  ownerNeed: number | null;
  subsidized: number | null;
  renterNeed: number | null;
  homeValue: number | null;
  shortNonResponse: number;
};
const incomes: Record<string, RecordData> = snapshot.byCsd;
const housing: Record<string, (typeof principal.byCsd)[keyof typeof principal.byCsd]> = { ...municipal.byCsd, ...principal.byCsd };

export function affordabilityFor(place: Place) {
  const csd = place.geo.principalCsd;
  if (csd?.level !== 'csd' || csd.dguid !== '2021A0005' + csd.id || csd.id.slice(0, 2) !== place.geo.province.id) return null;
  const datum = incomes[csd.id];
  const costs = housing[csd.id];
  if (!datum || !costs) return null;
  const beforeTax = datum.household[0];
  const multiple = datum.homeValue != null && beforeTax != null && beforeTax > 0 ? datum.homeValue / beforeTax : null;
  return { ...datum, ...costs, valueToIncome: multiple, csd };
}
export type Affordability = NonNullable<ReturnType<typeof affordabilityFor>>;

export function renterShare([below, atLeast]: Pair) {
  if (below == null || atLeast == null || below + atLeast === 0) return null;
  return { percent: atLeast / (below + atLeast) * 100, atLeast, total: below + atLeast };
}

export function afterHousing(annualAfterTax: number | null, cost: number | null) {
  return annualAfterTax == null || cost == null ? null : annualAfterTax / 12 - cost;
}

function incomeMetric(after: boolean): MetricDef {
  const label = 'Median household income ' + (after ? 'after' : 'before') + ' tax';
  return {
    id: after ? 'household_income_after_tax' : 'household_income_before_tax',
    label: label + ' · 2020', shortLabel: label, category: 'housing', unit: 'CAD_year', decimals: 0,
    higherIs: 'neutral', description: label + ' in 2020, all private households in the principal municipality.',
    comparabilityNote: '2020 income includes pandemic transfers. It describes all households, including owners.',
    geoLevel: 'csd', periodType: 'year', sourceIds: [incomeId], mapLayer: true,
  };
}

function shareMetric(id: string, shortLabel: string, scope: string): MetricDef {
  return {
    id, shortLabel, label: shortLabel + ' · 2021 Census', category: 'housing', unit: 'percent', decimals: 1,
    higherIs: 'worse', description: scope, comparabilityNote: scope,
    geoLevel: 'csd', periodType: 'census', sourceIds: [housingId], mapLayer: true,
  };
}

const fields: [MetricDef, (r: Affordability) => number | null][] = [
  [incomeMetric(false), r => r.household[0]],
  [incomeMetric(true), r => r.household[1]],
  [shareMetric('shelter_cost_burden', 'Households spending 30%+ on shelter', burdenScope), r => r.burden],
  [shareMetric('renter_cost_burden', 'Renters spending 30%+ on shelter', burdenScope), r => r.renterPercent],
  [shareMetric('owner_cost_burden', 'Owners spending 30%+ on shelter', burdenScope), r => r.ownerPercent],
  [shareMetric('core_housing_need', 'Core housing need', needScope + ' ' + burdenScope), r => r.need],
];
export const affordabilityMetrics = fields.map(([metric]) => metric);

export function affordabilityObservations(place: Place): Observation[] {
  const row = affordabilityFor(place);
  if (!row) return [];
  return fields.map(([metric, read]) => {
    const value = read(row);
    const income = metric.sourceIds[0] === incomeId;
    const rate = income ? row.shortNonResponse : row.nonResponsePercent;
    return {
      placeId: place.id, geo: row.csd, sourceId: metric.sourceIds[0], metricId: metric.id,
      period: income ? '2020' : '2021', value,
      flags: value == null ? ['not_available'] : rate >= 20 ? ['use_with_caution'] : [],
      note: rate >= 20 ? 'High census non-response (' + rate.toFixed(1) + '%).' : undefined,
    };
  });
}
