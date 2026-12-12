import type { Flag, GeoRef, ProvinceCode } from './contract';

export interface ProgramListing {
  text: string;
  url: string | null;
}

export interface Campus {
  city: string;
  sourceCity: string;
  institutionName: string;
  campus: string;
  province: ProvinceCode;
  csdId: string | null;
  placeId: string | null;
  pgwpListed: boolean;
  pgwpPrograms: ProgramListing[];
}

export interface StudySchool {
  dliNumber: string;
  name: string;
  names: string[];
  province: ProvinceCode | null;
  provinces: ProvinceCode[];
  publicPrivate: string;
  institutionType: string | null;
  campuses: Campus[];
  pgwpListed: boolean;
  pgwpPrograms: ProgramListing[];
  sourceUpdated: string;
  retrievedAt: string;
}

export interface SchoolDirectory {
  sourceId: string;
  sourceUpdated: string;
  retrievedAt: string;
  schools: StudySchool[];
}

export interface PolicyClaim {
  id: string;
  title: string;
  text: string;
  quotes: string[];
  url: string;
  sourceId: string;
  sourceUpdated: string;
  checkedAt: string;
  reviewDue: string;
  needsReview: boolean;
}

export interface FieldWindow {
  relation: 'before' | 'after';
  date: string;
}

export interface ListedField {
  category: string;
  cip: string;
  title: string;
  studyPermitEligibility: string;
  pgwpEligibility: string;
  studyPermitWindows: FieldWindow[] | null;
  pgwpWindows: FieldWindow[] | null;
  series: { code: string; title: string } | null;
  subseries: { code: string; title: string } | null;
}

export interface FieldDirectory {
  sourceId: string;
  sourceUpdated: string;
  retrievedAt: string;
  rows: ListedField[];
}

export interface CensusFieldSeries {
  code: string;
  title: string;
  count: number;
  share: number;
  ciLow: number | null;
  ciHigh: number | null;
  cipPrefixes: string[];
}

export interface CredentialFields {
  total: number | null;
  series: CensusFieldSeries[];
  flags?: Flag[];
  unavailableSeries?: Record<string, Flag[]>;
}

export interface OccupationFields {
  sourceId: string;
  period: string;
  geo: GeoRef;
  coverage: { excludedOccupationAggregates: { code: string; includes: string[] }[] };
  byNoc: Record<string, { college: CredentialFields; bachelors: CredentialFields }>;
}

export interface PermitRange {
  low: number | null;
  high: number | null;
}

export interface PermitCount extends PermitRange {
  suppressedCells: number;
  missingCells: number;
  flags: Flag[];
}

export interface PlacePermitCount extends PermitCount {
  exclusiveHigh: number | null;
  inclusiveLow: number | null;
}

export interface PlacePermitFlow {
  monthly: PlacePermitCount[];
  rolling12: (PlacePermitCount | null)[];
  annual: Record<string, PlacePermitCount>;
  per1000: PermitRange;
  change: PermitRange & { baselineYear: string };
  population: { value: number | null; period: string | null; sourceId: string } | null;
  wideRange: boolean;
  includedSchools: number;
  exclusiveSchools: number;
  multiCampus: (PermitCount & { dliNumber: string; name: string; cities: string[]; placeIds: string[] })[];
}

export interface DetailedFields {
  sourceId: string;
  fields: Record<string, string>;
  limit: number;
  minimumCount: number;
  pairs: [noc: string, subseries: string, count: number, ciLow: number | null, ciHigh: number | null][];
}

export interface StudyPermits {
  municipal?: {
    points: (PlacePermitCount | null)[];
    byPlace: Record<string, Omit<PlacePermitFlow, 'monthly' | 'rolling12'> & { monthly: number[]; rolling12: number[] }>;
  };
  sourceId: string;
  sourceUpdated: string;
  directoryDate: string;
  months: string[];
  latestMonth: string;
  byPlace: Record<string, PlacePermitFlow>;
  byProvince: Partial<Record<ProvinceCode, { sourceId: string; monthly: PermitCount[] }>>;
  coverage: { firstMonth: string; lastMonth: string; national: number | null; matched: PermitRange; unmatched: PermitRange; matchedPercent: PermitRange; targetPercent: number;
    locationVolumes?: Partial<Record<'exclusiveToOnePlace' | 'sharedOrPartlyLocated' | 'outsideCoveredPlaces' | 'unresolvedWithoutLocatedCampus', PermitRange>>;
  };
  historicalCoverage: { firstMonth: string; lastMonth: string; matchedPercent: PermitRange };
  annotations: { date: string; label: string; url: string }[];
}
