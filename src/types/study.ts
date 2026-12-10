import type { ProvinceCode } from './contract';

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
