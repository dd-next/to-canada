import { affordabilityFor, affordabilityInsightId, afterHousing, housingId, incomeId } from '../../data/affordability';
import { formatCAD, formatPercent } from '../../lib/format';
import type { ChartSpec, Finding, Insight, Place } from '../../types/contract';
import { orderInsights, type InsightSummary } from './model';

const sourceIds = [incomeId, housingId];

/** A difference of medians is a scenario, never an observed household balance. */
export function incomeInsight(places: Place[]): Insight | null {
  const excluded: string[] = [];
  const rows = places.flatMap(place => {
    const r = affordabilityFor(place);
    if (!r || r.nonResponsePercent >= 20 || r.shortNonResponse >= 20 || r.household[1] == null || r.single[1] == null) {
      excluded.push(place.name);
      return [];
    }
    return [{
      id: place.id, name: r.csd.name, cost: r.renterMedian, subsidy: r.subsidized, need: r.need,
      household: r.household[1], single: r.single[1],
    }];
  });
  if (rows.length < 3) return null;
  const findings: Finding[] = [];
  const charts: ChartSpec[] = [];
  for (const key of ['household', 'single'] as const) {
    const group = key === 'household' ? 'All households' : 'One-person households';
    const sorted = rows.map(r => ({ ...r, balance: afterHousing(r[key], r.cost)! }))
      .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
    const first = sorted[0];
    const top = sorted.slice(0, 3);
    const value = Math.round(first.balance);
    findings.push({
      id: key, kind: 'calculation', headline: group + ' · ' + first.name + ' leads this illustration',
      detail: 'The three largest monthly amounts are ' + top.map(r => r.name + ' (' + formatCAD(r.balance) + ')').join(', ') +
        '. Each estimate subtracts the local median renter shelter payment from a monthly income benchmark covering owners and renters.',
      stat: { value, unit: 'CAD_month', label: 'Illustrative amount left in ' + first.name, period: '2020 income and 2021 costs' },
      calc: first.name + ' · ' + formatCAD(first[key]) + ' after tax ÷ 12 − ' + formatCAD(first.cost) + ' for shelter ≈ ' + formatCAD(value) + ' per month.',
      sourceIds, placeIds: top.map(r => r.id),
    });
    charts.push({
      id: 'income-after-shelter-' + key, type: 'bar_ranked', unit: 'CAD_month',
      title: group + ' · largest illustrative monthly amounts',
      subtitle: 'Median 2020 after-tax income ÷ 12 less median 2021 renter shelter costs. Rounded to the nearest dollar.',
      series: [{ id: key, label: group, points: sorted.slice(0, 10).map(r => ({ x: r.name, y: Math.round(r.balance), placeId: r.id })) }],
      notes: 'Existing tenancies include subsidized homes. The results do not predict a new tenant’s expenses.',
      sourceIds,
    });
    if (key === 'household') {
      const context = sorted.slice(0, 10).filter(r => r.need != null && r.subsidy != null)
        .sort((a, b) => b.need! - a.need!)[0];
      if (context) findings.push({
        id: 'context', kind: 'observation', sourceIds: [housingId], placeIds: [context.id], metricId: 'core_housing_need',
        headline: 'A low shelter payment can coexist with housing need in ' + context.name,
        detail: 'In ' + context.name + ', ' + formatPercent(context.subsidy) + ' of tenant households lived in subsidized housing. The median renter payment was ' +
          formatCAD(context.cost) + ' a month. The core need measure also considers major repairs, bedroom shortages and the cost of acceptable alternatives.',
        stat: { value: context.need!, unit: 'percent', label: 'Assessed households in core housing need', period: '2021 Census' },
      });
    }
  }
  return {
    id: affordabilityInsightId, topic: 'housing', title: 'What was left after a typical shelter payment?',
    question: 'Where did median after-tax income stretch furthest against renter costs?',
    dek: 'An illustration for ' + rows.length + ' municipalities pairs 2020 household income with 2021 renter costs. The difference between two medians cannot tell us the balance of a typical renter or what a new lease costs today.',
    findings, charts, sourceIds, computedAt: new Date().toISOString(),
    relatedPlaceIds: [...new Set(charts.flatMap(c => c.series[0].points.map(p => p.placeId!)))],
    interpretation: [
      'Compare the two charts to see how the choice of household changes the result. A city with more multi-earner households can have a higher overall median.',
      'A new arrival may face different rents and may have limited access to subsidized housing. Food, transport and other local costs still come out of the remaining amount. Use Budget with an actual rent quote and your own income.',
    ],
    methodology: [
      'Match both measures to the same 2021 census subdivision. Convert annual after-tax household income to a monthly equivalent by dividing by twelve.',
      'Subtract the 2021 median monthly renter shelter cost for all unit sizes, including applicable utilities. Order by the unrounded difference and display the ten highest examples for each household group.',
      'Exclude missing inputs and municipalities with short- or long-form non-response of 20% or more. This is an editorial caution threshold.' +
        (excluded.length ? ' Excluded places include ' + excluded.sort().join(', ') + '.' : ''),
    ],
    limitations: [
      'The income includes government transfers during the pandemic. The calculation uses nominal dollars from different years and does not adjust for inflation.',
      'The two medians describe different populations. Renters may earn different incomes and live in different unit sizes. These examples cannot replace the official 30% indicator.',
    ],
  };
}

export function withIncomeInsight(index: InsightSummary[], story: Insight | null) {
  if (!story) return orderInsights(index);
  const { id, topic, title, question, dek, relatedPlaceIds, sourceIds } = story;
  const lead = story.findings[0];
  return orderInsights([...index, { id, topic, title, question, dek, relatedPlaceIds, sourceIds, leadStat: lead.stat, leadHeadline: lead.headline }]);
}
