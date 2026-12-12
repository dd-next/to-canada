import type { ProvinceCode } from './contract';

export type RegulationStatus = 'regulated' | 'not_regulated' | 'varies' | 'unknown';
export type RegulationRequirement =
  | 'licence' | 'registration' | 'certification' | 'classification' | 'qualification'
  | 'compulsory_trade' | 'mandatory_training' | 'title_protection' | 'listing' | 'none';

/** One (occupation, province or territory[, variant]) record: public/data/regulation.json. */
export interface RegulationRecord {
  noc: string;
  jurisdiction: ProvinceCode;
  /** Set for records that apply to one kind of work within a NOC (for example cannabis store workers within 64100). */
  variant?: string;
  status: RegulationStatus;
  requirement: RegulationRequirement | null;
  /** notReadable: the regulator's own site refused automated access, so its pages were not read. */
  regulator?: { name: string; url: string; notReadable?: boolean };
  protectedTitles?: string[];
  internationalRoute?: { summary: string; url: string };
  /** References to shared, independently sourced guidance for this role and jurisdiction. */
  pathways?: string[];
  supporting?: string[];
  tradeRoute?: {
    rule: string;
    recognition: string;
    exams: string;
    fees: string;
    timing: string;
    sources: { id: string; title: string; url: string; lastChecked: string }[];
  };
  notes?: string;
  sourceId: string;
  sourceUrl: string;
  /** False when the cited page refused automated access (the record then rests on other pages or is 'unknown'). */
  sourceRead: boolean;
  /** ISO date the official page was read. */
  lastChecked: string;
  groupId: string;
}

export interface RegulationOccupation {
  noc: string;
  title: string | null;
  group: string;
  groupId: string;
  variant?: string;
  variantLabel?: string | null;
  /** Note that applies to every record of this group (mapping caveats, scope). */
  note?: string | null;
  jurisdictionsCovered: ProvinceCode[];
  jurisdictionsNotResearched: ProvinceCode[];
}

export interface LicensingPathway {
  title: string;
  recognition?: string;
  exams?: string;
  language?: string;
  practice?: string;
  fees?: string;
  timing?: string;
  abroad?: string;
  evidence: string[];
}

export interface RegulationTable {
  pathways: Record<string, LicensingPathway>;
  schemaVersion: 1;
  generatedAt: string;
  asOf: string;
  jurisdictions: ProvinceCode[];
  requirementTypes: { id: RegulationRequirement; label: string; meaning: string }[];
  statusTypes: { id: RegulationStatus; meaning: string }[];
  occupations: RegulationOccupation[];
  records: RegulationRecord[];
}
