import type { GeoRef } from './contract';

/**
 * One published Job Vacancy and Wage Survey value for an occupation:
 * [classification code used, value, Statistics Canada quality letter A-E, scope].
 * The code is the occupation's own unit group (5 digits) or the nearest published parent group
 * (4 minor group, 3 sub-major group, 2 major group, 1 broad occupational category).
 * scope 0 = the place's economic region, 1 = the province (used when the region has no published value).
 * A vacancy count can be a published 0 (Statistics Canada rounds counts to the nearest 5); a wage never is.
 */
export type VacancyPart = [code: string, value: number, quality: string, scope: 0 | 1];

/** [vacancy count part, average offered wage part]. Each is resolved on its own; null = not published at any level. */
/** A part nobody published is null, or Statistics Canada's status for the unit group: 'F' too unreliable to publish, 'x' suppressed. */
export type VacancyCell = [VacancyPart | 'F' | 'x' | null, VacancyPart | 'F' | 'x' | null];

/** One geography's all-occupation series, aligned with VacancyTable.periods (oldest first). */
export interface VacancyRegion {
  vacancies: (number | null)[];
  employees: (number | null)[];
  /** Percent; Statistics Canada's own rate, vacancies / (vacancies + payroll employees). */
  rate: (number | null)[];
  /** Average offered hourly wage, CAD. */
  wage: (number | null)[];
  /** One character per period: quality letter A-E for a value; 'F' too unreliable (value null), 'x' suppressed, '.' not available. */
  vacanciesQ: string;
  employeesQ: string;
  rateQ: string;
  wageQ: string;
}

/**
 * public/data/vacancies.json: Statistics Canada Job Vacancy and Wage Survey
 * (tables 14-10-0441-01 economic regions, all occupations; 14-10-0444-01 occupations).
 * Quarterly, not seasonally adjusted. Missing stays null; never 0.
 */
export interface VacancyTable {
  /** Region table SourceRecord. */
  sourceId: string;
  /** Occupation table SourceRecord. */
  occupationSourceId: string;
  frequency: 'quarterly';
  seasonalAdjustment: 'unadjusted';
  /** Latest region quarter, e.g. '2026-Q2'. */
  latest: string;
  /** Quarter of the occupation values. */
  occupationPeriod: string;
  /** Unit-group counts and quality indicators, with no fallback in either dimension. */
  occupationHistory?: {
    periods: string[];
    byNoc: Record<string, Record<string, [values: (number | null)[], quality: string]>>;
  };
  released: string | null;
  /** Region history quarters, oldest first. */
  periods: string[];
  /** Keys of `region` and of the cells: economic-region codes and province codes. */
  geos: Record<string, GeoRef>;
  region: Record<string, VacancyRegion>;
  /** Titles of the parent groups used as fallbacks, by classification code. */
  classes: Record<string, string>;
  /** byNoc[noc][economicRegionCode] */
  byNoc: Record<string, Record<string, VacancyCell>>;
}
