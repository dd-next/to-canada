/**
 * Job Vacancy and Wage Survey helpers: which published cell describes an occupation in a place, how to
 * label the level it was published at, and the region series behind the trend chart.
 *
 * JVWS reports what employers advertise for vacant jobs. It is not the wage of people employed in the
 * occupation (Job Bank) and it is published for economic regions, not cities.
 */
import type { Flag, GeoRef, Occupation, Place } from '../types/contract';
import type { VacancyCell, VacancyRegion, VacancyTable } from '../types/vacancies';
import { cleanGeoName, englishGeoName } from './format';

/** NOC 2021 hierarchy by code length, as Statistics Canada names it. */
export const LEVEL_NAMES: Record<number, string> = {
  5: 'unit group',
  4: 'minor group',
  3: 'sub-major group',
  2: 'major group',
  1: 'broad occupational category',
};

export const QUALITY_WORDS: Record<string, string> = { A: 'excellent', B: 'very good', C: 'good', D: 'acceptable', E: 'use with caution' };

export interface ResolvedPart {
  code: string;
  value: number;
  quality: string;
  /** 'unit group' ... 'broad occupational category'. */
  level: string;
  /** True when the published group is the occupation's own unit group. */
  exact: boolean;
  scope: 'region' | 'province';
  geo: GeoRef;
  /** Title of the group published (the occupation's own title when exact). */
  title: string;
  flags: Flag[];
}

export interface PlaceVacancies {
  regionKey: string;
  region: VacancyRegion;
  regionGeo: GeoRef;
  provinceKey: string | null;
  province: VacancyRegion | null;
  provinceGeo: GeoRef | null;
  /** Whether the region is the whole province or territory (PE, Yukon, NWT, Nunavut). */
  wholeProvince: boolean;
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Unit group 42202 · Early childhood educators and assistants" / "Minor group 4220 · Paraprofessional occupations in ...". */
export const partHeading = (p: ResolvedPart) => `${sentence(p.level)} ${p.code} · ${p.title}`;

export function regionOf(table: VacancyTable, place: Place): PlaceVacancies | null {
  const er = place.geo.economicRegions[0];
  const regionKey = er ? String(er.id) : null;
  const region = regionKey ? table.region[regionKey] : undefined;
  const regionGeo = regionKey ? table.geos[regionKey] : undefined;
  if (!regionKey || !region || !regionGeo) return null;
  const province = table.region[place.province] ?? null;
  const provinceGeo = table.geos[place.province] ?? null;
  const wholeProvince = !!provinceGeo && englishGeoName(regionGeo.name).split(',')[0].trim() === englishGeoName(provinceGeo.name);
  return { regionKey, region, regionGeo, provinceKey: province ? place.province : null, province, provinceGeo, wholeProvince };
}

function resolve(table: VacancyTable, occupation: Pick<Occupation, 'noc' | 'title'>, part: VacancyCell[number], info: PlaceVacancies): ResolvedPart | null {
  if (!Array.isArray(part)) return null;
  const [code, value, quality, scope] = part;
  const geo = scope === 1 ? info.provinceGeo : info.regionGeo;
  if (!geo || !Number.isFinite(value) || !occupation.noc.startsWith(code)) return null;
  const exact = code.length === 5;
  return {
    code,
    value,
    quality,
    level: LEVEL_NAMES[code.length] ?? 'group',
    exact,
    scope: scope === 1 ? 'province' : 'region',
    geo,
    title: exact ? occupation.title : (table.classes[code] ?? `Group ${code}`),
    flags: [scope === 1 ? 'provincial_value' : 'regional_value', ...(quality === 'E' ? (['use_with_caution'] as Flag[]) : [])],
  };
}

/** The published vacancy count and offered wage for an occupation in a place; each at its own most detailed level. */
export function lookupVacancy(table: VacancyTable, occupation: Pick<Occupation, 'noc' | 'title'>, place: Place): { vacancies: ResolvedPart | null; wage: ResolvedPart | null; info: PlaceVacancies | null; status: { vacancies: 'F' | 'x' | null; wage: 'F' | 'x' | null } } {
  const info = regionOf(table, place);
  const cell = info ? table.byNoc[occupation.noc]?.[info.regionKey] : undefined;
  if (!info || !cell) return { vacancies: null, wage: null, info, status: { vacancies: null, wage: null } };
  return { vacancies: resolve(table, occupation, cell[0], info), wage: resolve(table, occupation, cell[1], info), info, status: { vacancies: typeof cell[0] === 'string' ? cell[0] : null, wage: typeof cell[1] === 'string' ? cell[1] : null } };
}

/** "Economic region: Lower Mainland–Southwest" or "Province-wide value (British Columbia)". */
export function partWhere(p: ResolvedPart): string {
  const name = cleanGeoName(p.geo.name).split(',')[0].trim();
  if (p.scope === 'region') return `Economic region: ${name}`;
  return `Province-wide value (${name})`;
}

/** Why nothing is published for the occupation's own unit group, in Statistics Canada's words. */
export const statusText = (code: 'F' | 'x' | null) =>
  code === 'x' ? 'Suppressed by Statistics Canada (x) for the unit group itself' : code === 'F' ? 'Too unreliable to publish (F) for the unit group itself' : null;

export const qualityText = (q: string) => (QUALITY_WORDS[q] ? `Statistics Canada quality ${q} (${QUALITY_WORDS[q]})` : null);

/** Last value of a region series with its quality letter. */
export function latestOf(region: VacancyRegion, key: 'vacancies' | 'employees' | 'rate' | 'wage'): { value: number | null; quality: string } {
  const values = region[key];
  const q = region[`${key}Q` as 'vacanciesQ'];
  const i = values.length - 1;
  return { value: i >= 0 ? values[i] : null, quality: i >= 0 ? q[i] : '.' };
}

/** Why a region value is missing, from its quality character. */
export function missingFlag(quality: string): Flag {
  return quality === 'F' ? 'too_unreliable' : quality === 'x' ? 'suppressed' : 'not_available';
}
