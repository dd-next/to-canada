import type { SourceRecord } from '../types/contract';
import { planningSources } from './planning';
import { affordabilitySources } from './affordability';
import { healthSources } from './healthSources';
import permitAllocations from './permit-allocations.json';
import { safetySources } from './safety';

export const supplementSources: SourceRecord[] = [
  ...planningSources, ...affordabilitySources, ...healthSources, ...safetySources, ...permitAllocations.sources,
];

export const verificationGroup = new Map([
  ...permitAllocations.sources.map(s => [s.id, 'allocations'] as const),
  ...safetySources.map(s => [s.id, 'safety'] as const),
  ...healthSources.map(s => [s.id, 'health'] as const),
]);
