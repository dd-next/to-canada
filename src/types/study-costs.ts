import type { Flag, ProvinceCode } from './contract';

export interface CostPoint {
  value: number | null;
  status: string;
  symbol: string;
  flags: Flag[];
}

export interface PublishedField {
  id: string;
  label: string;
  parentId: string | null;
  classificationCode?: string | null;
}

interface TableGeography {
  id: string;
  label: string;
  dguid: string;
}

export interface TuitionSeries {
  geo: string;
  level: 'undergraduate' | 'graduate';
  studentStatus: 'international' | 'canadian';
  fieldId: string | null;
  sourceId: string;
  coordinate: string;
  points: CostPoint[];
}

export interface TuitionTable {
  sourceId: string;
  sourceUpdated: string;
  priceBasis: string;
  periods: string[];
  geographies: Record<string, TableGeography>;
  fields: Record<TuitionSeries['level'], PublishedField[]>;
  fieldSourceIds: Record<TuitionSeries['level'], string>;
  classificationPeriod: string;
  classificationUpdated: string;
  series: TuitionSeries[];
  byCip: Record<string, { undergraduate: string[]; graduate: string[]; reason: string | null;
    credentialEvidence?: { sourceId: string; prefix: string; text: string }[] }>;
  notes: string[];
}

export interface GraduateCell {
  count: number | null;
  median: number | null;
  countStatus: string;
  medianStatus: string;
  countFlags: Flag[];
  medianFlags: Flag[];
}

export interface GraduateHorizon {
  sourceId: string;
  sourceUpdated: string;
  cohort: string;
  earningsYear: number;
  priceBasis: string;
  cells: Record<string, GraduateCell>;
}

export interface GraduateTable {
  geographies: Record<string, TableGeography>;
  qualifications: PublishedField[];
  fields: PublishedField[];
  horizons: Record<'2' | '5', GraduateHorizon>;
  byCip: Record<string, { fieldIds: string[]; reason: string | null; professionalQualificationId?: string; qualificationNote?: string }>;
  notes: string[];
}

export interface CostReference {
  sourceId: string;
  url: string;
  sourceUpdated: string | null;
  retrievedAt: string | null;
  status: 'ok' | 'partial';
}

export interface StudentBudgetData {
  sourceId: string;
  sourceUpdated: string;
  period: string;
  priceBasis: string;
  byProvince: Partial<Record<ProvinceCode, Record<TuitionSeries['level'], CostPoint>>>;
  permitFee: number | null;
  biometricsIndividual: number | null;
  biometricsFamily: number | null;
  familyMinimums: number[];
  additionalPerson: number | null;
  effectiveFrom: string;
  workHours: number;
  fundsRegion: string;
  sources: Record<'tuition' | 'biometrics' | 'quebec', CostReference> &
    Record<'fees' | 'funds' | 'work', CostReference & { reviewDue: string; needsReview: boolean }>;
}
