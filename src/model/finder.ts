import type { CoreData } from '../data/core';
import type { OutlookTable } from '../types/outlooks';
import type { StudentBudgetData } from '../types/study-costs';
import { buildModel, type Scenario } from '../components/budget/scenario';
import { studentRates } from '../components/budget/studentRates';
import { lookupOutlook } from '../lib/outlook';
import stationDirectory from '../data/municipal-environment.json';
import { municipalValue } from './shortlist';
import { cityRankingReason } from '../lib/comparability';

export const factors = ['budget', 'outlook', 'transit', 'winter'] as const;
export type Weights = Record<typeof factors[number], number>;
export const defaults: Weights = { budget: 5, outlook: 3, transit: 1, winter: 1 };

export function totalWeight(weights: Weights) {
  return factors.reduce((sum, id) => sum + weights[id], 0);
}

// Fixed anchors prevent a missing observation from changing any other place's score.
export function scoreCity(values: Record<keyof Weights, number | null>, weights: Weights, outlookCoverage = 1) {
  const total = totalWeight(weights);
  let score = 0;
  let covered = 0;
  const parts = factors.filter(id => weights[id] > 0).map(id => {
    const value = values[id];
    const available = value !== null && Number.isFinite(value);
    const max = 100 * weights[id] / total;
    const points = available ? Math.min(1, Math.max(0, value)) * max : 0;
    score += points;
    if (available) covered += weights[id] * (id === 'outlook' ? outlookCoverage : 1);
    return { id, points, max, available };
  });
  return { score, parts, coverage: total ? 100 * covered / total : 0 };
}

export function findCities(core: CoreData, scenario: Scenario, weights: Weights, outlooks?: OutlookTable, study?: StudentBudgetData) {
  const occupations = [scenario.noc, scenario.secondNoc].filter((code): code is string => !!code);
  const active = { ...weights, outlook: occupations.length ? weights.outlook : 0 };
  return core.places.map(place => {
    const model = buildModel(core, place, scenario, {
      studyRates: studentRates(study, place.province, scenario.study.level),
    });
    const { monthlyBalance, monthlySpending, missingRequiredRecurring, missingOneTime, savingsAfterArrival } = model.result;
    const missing = [...missingRequiredRecurring, ...missingOneTime];
    const roles = occupations.map(noc => {
      const cell = outlooks && lookupOutlook(outlooks, noc, place);
      return { noc, outlook: cell && !cell.fallback ? cell : null };
    });
    const known = roles.filter(role => role.outlook).length;
    const matches = roles.filter(role => role.outlook && role.outlook.rating >= 2).length;
    const obs = core.obsIndex.get(place.id);
    const read = (id: string) => {
      const o = obs?.get(id);
      return o && !cityRankingReason(o, place, core.metricById.get(id)) && Number.isFinite(o.value) && !o.flags?.some(f => ['too_unreliable', 'suppressed', 'not_available'].includes(f)) ? o : null;
    };
    const metro = read('commute_transit_share');
    const transit = metro?.geo.level === 'cma' && metro.period === '2021'
      ? metro : municipalValue(core, place, 'municipal_transit_share');
    const station = stationDirectory.find(row => row.id === place.id)?.station;
    const winter = station ? {
      value: station.january, geo: { name: station.name }, period: '1991-2020', url: station.url,
    } : read('clim_jan_mean_temp');
    const rating = scoreCity({
      budget: missing.length || (savingsAfterArrival !== null && savingsAfterArrival < 0) ? null
        : monthlyBalance === null ? (6000 - monthlySpending) / 5000 : (monthlyBalance + 1500) / 3000,
      outlook: known ? matches / roles.length : null,
      transit: transit?.value == null ? null : transit.value / 25,
      winter: winter?.value == null ? null : (winter.value + 25) / 30,
    }, active, roles.length ? known / roles.length : 0);
    const reason = missing.length ? 'Missing costs · ' + missing.join(', ') +
      (!model.buying && model.rent.value === null ? ' · ' + model.rent.missingWhy : '')
      : savingsAfterArrival !== null && savingsAfterArrival < 0 ? 'Cash shortfall on arrival'
      : !rating.coverage ? 'No data for selected priorities' : null;
    return { place, model, roles, outlook: roles[0]?.outlook ?? null, edition: outlooks?.edition, transit, winter, ...rating, reason };
  }).sort((a, b) => b.score - a.score || b.coverage - a.coverage || a.place.name.localeCompare(b.place.name, 'en'));
}
