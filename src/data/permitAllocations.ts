import snapshot from './permit-allocations.json';
import { formatNumber } from '../lib/format';
import type { ChartSpec, ProvinceCode } from '../types/contract';

export type AllocationArea = ProvinceCode | 'CA';
export interface Allocation {
  spaces: number;
  target: number | null;
  graduate?: number;
  other?: number;
}

export const { plans, observations, approximateIssued2025 } = snapshot;
export const latestPlan = plans[plans.length - 1];
export const allocationInsightId = 'international-student-cap';
export const noticeId = (year: number) => `ircc-allocations-${year}`;
export const allocationUrl = (area?: string, year?: number) => {
  const params = new URLSearchParams();
  if (area && area !== 'CA') params.set('province', area);
  if (year) params.set('year', String(year));
  return '/study/allocations' + (params.size ? '?' + params.toString() : '');
};

export function spaceChange(current: number, previous?: number) {
  if (previous == null) return 'No earlier cap';
  const difference = current - previous;
  const count = formatNumber(difference, 0, { signed: true });
  if (previous === 0) return count + ' (zero base)';
  return count + ' (' + formatNumber(100 * difference / previous, 1, { signed: true }) + '%)';
}

export function allocationChart(area: AllocationArea, name: string): ChartSpec {
  return {
    id: 'cap-spaces-' + area, type: 'line', unit: 'count',
    title: name + ' · application spaces',
    subtitle: 'Maximum spaces allocated to applicants covered by each cap year.',
    series: [{ id: 'spaces', label: 'Spaces', points: plans.map(p => ({ x: String(p.year), y: p.regions[area].spaces })) }],
    sourceIds: plans.map(p => noticeId(p.year)),
    dataNote: 'The first cap ran from January 22, 2024 to January 21, 2025. The 2025 cap began January 22 and ended December 31. Graduate coverage changed in 2025 and 2026.',
    notes: 'The 2025 cap included graduate students. From 2026, qualifying public master’s and doctoral programs are exempt.',
  };
}
