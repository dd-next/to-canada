import type { Place, ProvinceCode } from '../types/contract';
import type { DirectoryPosting } from '../types/jobs';
import type { RegulationRecord, RegulationStatus, RegulationTable } from '../types/regulation';
import { PROVINCES } from './places';

export const STATUS_LABEL: Record<RegulationStatus, string> = {
  regulated: 'Regulated',
  varies: 'Rules vary',
  not_regulated: 'Not regulated',
  unknown: 'Not confirmed',
};

export const UNKNOWN_TEXT = 'Not confirmed from an official page we could read — check with the regulator.';

/** Records review is due after this many days (matches pipeline/freshness.py). */
export const REVIEW_DUE_DAYS = 180;

export const requirementLabel = (table: RegulationTable, record: RegulationRecord): string | null =>
  record.requirement ? (table.requirementTypes.find((t) => t.id === record.requirement)?.label ?? record.requirement) : null;

export const requirementMeaning = (table: RegulationTable, record: RegulationRecord): string | null =>
  record.requirement ? (table.requirementTypes.find((t) => t.id === record.requirement)?.meaning ?? null) : null;

export const recordsFor = (table: RegulationTable, noc: string, variant?: string): RegulationRecord[] =>
  table.records.filter((r) => r.noc === noc && (r.variant ?? '') === (variant ?? ''));

export const isReviewDue = (lastChecked: string, now = Date.now()): boolean => {
  const t = Date.parse(lastChecked);
  return !Number.isFinite(t) || (now - t) / 86_400_000 > REVIEW_DUE_DAYS;
};

/** "Certification required in BC", "Mandatory training in ON", "Rules vary in QC"; null when nothing confirmed. */
export function badgeText(table: RegulationTable, r: RegulationRecord): string | null {
  const label = requirementLabel(table, r);
  if (r.status === 'regulated' && label) {
    const need: Record<string, string> = {
      licence: 'Licence required', registration: 'Registration required', certification: 'Certification required',
      classification: 'Classification required', qualification: 'Qualification rules apply', compulsory_trade: 'Compulsory trade',
      mandatory_training: 'Mandatory training', title_protection: 'Protected title', listing: 'Professional listing', none: 'No requirement',
    };
    return `${need[r.requirement ?? ''] ?? label} in ${r.jurisdiction}`;
  }
  if (r.status === 'varies') return `Rules vary in ${r.jurisdiction}`;
  return null;
}

const NAME_TO_CODE: Record<string, ProvinceCode> = Object.fromEntries(
  (Object.entries(PROVINCES) as [ProvinceCode, { name: string }][]).map(([code, v]) => [v.name.toLowerCase(), code]),
);

/** Provinces named in a posting's location text ("Calgary, AB", "Edmonton, Alberta"), falling back to its place ids. */
export function postingProvinces(job: DirectoryPosting, places: Map<string, Place>): ProvinceCode[] {
  const found = new Set<ProvinceCode>();
  const codes = Object.keys(PROVINCES) as ProvinceCode[];
  for (const code of codes) if (new RegExp(`(^|[\\s,·(])${code}(?=$|[\\s,.·)])`).test(job.location)) found.add(code);
  const lower = job.location.toLowerCase();
  for (const [name, code] of Object.entries(NAME_TO_CODE)) if (lower.includes(name)) found.add(code);
  if (found.size === 0) for (const id of job.placeIds) { const p = places.get(id); if (p) found.add(p.province); }
  return [...found];
}

/**
 * Occupation mapping for job postings that is documented in docs/DATA_CONTRACT.md:
 *  - ECE postings (field "ece") -> 42202;
 *  - cannabis STORE roles (SNDL postings titled keyholder / store supervisor / store manager / budtender) -> 64100, variant cannabis-retail-store-worker;
 *  - postings whose title names a behaviour analyst or BCBA -> 41301, variant behaviour-analyst.
 * Anything else gets no regulation badge.
 */
/** Exclude assistant roles from educator-only badges: assistants (ECA) and anything not clearly an ECE role. */
const EDUCATOR_ROLE = /\b(early childhood educator|RECE|ECE)\b/i;
const ASSISTANT_ROLE = /\bassistants?\b|\bECA\b/i;

/**
 * Whether a record's requirement applies to the role: Ontario registers educators (RECE), not assistants, so no Ontario
 * ECE badge on assistant postings or on a group header that covers educators and assistants (title null).
 */
export function recordAppliesToRole(record: RegulationRecord, title: string | null): boolean {
  if (record.noc === '42202' && ['ON', 'YT', 'PE'].includes(record.jurisdiction)) {
    return title !== null && EDUCATOR_ROLE.test(title) && !ASSISTANT_ROLE.test(title);
  }
  return true;
}

export function regulationTarget(job: DirectoryPosting): { noc: string; variant?: string } | null {
  if (job.fields?.length === 1 && job.fields[0] === 'ece') return { noc: '42202' };
  if (/\b(behaviou?r analyst|BCBA)\b/i.test(job.title)) return { noc: '41301', variant: 'behaviour-analyst' };
  if (job.collections.includes('sndl-cannabis-careers') && /^(interim multi unit )?(keyholder|store (supervisor|manager)|budtender)\b/i.test(job.title)) {
    return { noc: '64100', variant: 'cannabis-retail-store-worker' };
  }
  return null;
}
