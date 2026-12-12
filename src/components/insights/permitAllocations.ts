import { allocationChart, allocationInsightId, noticeId, observations, plans } from '../../data/permitAllocations';
import { formatNumber } from '../../lib/format';
import type { Insight, InsightSummary } from '../../types/contract';

const [preCap, first, second] = observations;
const [initial, expanded, reduced, latest] = plans;
const initialSpaces = initial.regions.CA.spaces;
const reducedSpaces = reduced.regions.CA.spaces;
const notices = plans.map(p => noticeId(p.year));
const processed = 'ircc-study-processed';
const arrivals = 'ircc-student-arrivals';
const impacts = 'ircc-study-cap-impacts';
const change = (next: number, prior: number) => Math.round(1000 * (next - prior) / prior) / 10;

export const allocationInsight: Insight = {
  id: allocationInsightId, topic: 'study',
  title: 'Fewer students arrived before the sharpest cut in application spaces',
  question: 'How did access to international education change after Canada introduced the cap?',
  dek: 'New student arrivals fell sharply between 2024 and 2025. Canada’s allocation barely moved that year, but more groups of applicants came under the cap. Published limits alone cannot explain the decline.',
  sourceIds: [...notices, processed, arrivals, impacts], relatedPlaceIds: [], computedAt: '2026-12-12',
  findings: [
    {
      id: 'arrivals', kind: 'calculation', placeIds: [], sourceIds: [arrivals],
      headline: 'Canada recorded fewer than half as many new student arrivals in 2025 as in 2024.',
      detail: 'The annual total fell from ' + formatNumber(first.arrivals) + ' to ' + formatNumber(second.arrivals) +
        '. IRCC counts people issued study permits and excludes extensions and asylum claimants from this series.',
      stat: { value: change(second.arrivals!, first.arrivals!), unit: 'percent', label: 'Change in new student arrivals', period: '2025 vs 2024' },
      calc: '(' + formatNumber(second.arrivals) + ' − ' + formatNumber(first.arrivals) + ') ÷ ' + formatNumber(first.arrivals) + ' × 100.',
    },
    {
      id: 'processing', kind: 'observation', placeIds: [], sourceIds: [processed],
      headline: 'The number of new applications processed had already fallen in the first cap year.',
      detail: 'IRCC processed new applications for ' + formatNumber(preCap.processed) + ' people in 2023, ' +
        formatNumber(first.processed) + ' in 2024 and ' + formatNumber(second.processed) +
        ' in 2025. These totals include withdrawals and refusals. An applicant may have filed in a different year.',
    },
    {
      id: 'scope', kind: 'calculation', placeIds: [], sourceIds: [...notices, impacts],
      headline: 'Graduate students shared the 2025 cap. Public graduate degrees became exempt in 2026.',
      detail: 'The allocation moved from ' + formatNumber(initialSpaces) + ' spaces in 2024 to ' +
        formatNumber(expanded.regions.CA.spaces) + ' in 2025, including ' + formatNumber(expanded.regions.CA.graduate) +
        ' graduate spaces. IRCC says some spaces went unused in both years. In 2026 the total fell to ' +
        formatNumber(reducedSpaces) + ', with ' + formatNumber(latest.regions.CA.spaces) + ' announced for 2027.',
      stat: { value: change(reducedSpaces, expanded.regions.CA.spaces), unit: 'percent', label: 'Change in allocated spaces, different cohorts', period: '2026 vs 2025' },
      calc: '(' + formatNumber(reducedSpaces) + ' − ' + formatNumber(expanded.regions.CA.spaces) + ') ÷ ' + formatNumber(expanded.regions.CA.spaces) + ' × 100.',
    },
  ],
  charts: [
    {
      id: 'applications-processed', type: 'line', unit: 'persons', title: 'New study permit applications processed in Canada',
      subtitle: 'Persons in finalized applications, including approvals, refusals and withdrawals.',
      series: [{ id: 'processed', label: 'People', points: [preCap, first, second].map(r => ({ x: r.period, y: r.processed })) }],
      notes: 'Calendar years. IRCC rounds to five. Partial 2026 data are excluded.', sourceIds: [processed],
    },
    allocationChart('CA', 'Canada'),
  ],
  interpretation: [
    'For applicants, the practical question is whether a particular school can provide an attestation letter for a program. Only the school can confirm current availability. An exemption can change that first step while other study permit requirements still apply.',
    'Recruitment, demand and financial requirements also changed. National totals cannot isolate the effect of the cap or determine an applicant’s chances.',
  ],
  methodology: [
    'Compare full calendar years from IRCC’s national arrivals table and new application processing workbook. Keep the application limits in their own cap years.',
    'Use the final 2024 allocation after top-ups and each subsequent published allocation. Use IRCC’s national total for 2024, which exceeds the sum of the regional rows by one.',
  ],
  limitations: [
    'An application space is capacity. There are no campus vacancies or comparable counts of applications received under the cap in these releases.',
    'Graduate coverage changed twice. Neither year-over-year difference measures access for a fixed group. Arrivals exclude extensions and do not measure campus enrolment.',
  ],
};

export const allocationSummary: InsightSummary = {
  ...allocationInsight, leadHeadline: allocationInsight.findings[0].headline, leadStat: allocationInsight.findings[0].stat,
};
