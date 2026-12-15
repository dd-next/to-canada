/**
 * The user's arrival-budget scenario: what they typed on the Budget page.
 *
 * Privacy: the scenario lives ONLY in this browser's localStorage (STORAGE.budget).
 * Personal amounts enter a URL only through explicit scenario sharing.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { STORAGE } from '../../config';
import type { Observation, Place } from '../../types/contract';
import { computeBudget, mbmMonthly, type BudgetInputs, type BudgetLine, type BudgetResult } from '../../model/budget';
import { monthlyPay, takeHome, firstYear, type FirstYear, type IncomePlan } from '../../model/firstYear';
import { depositLimit } from '../../model/deposits';
import { studentRates } from './studentRates';
import { DEFAULT_STUDENT, studentCosts, type StudentInputs, type TuitionLevel, type StudentRates } from '../../model/student';
import type { CoreData } from '../../data/core';
import { cleanGeoName, geoQualifier, missingReason } from '../../lib/format';
import { UNIT_TYPE_ORDER, unitTypeSlug } from '../../lib/layers';

export const UNIT_TYPES = UNIT_TYPE_ORDER;
export type UnitType = (typeof UNIT_TYPES)[number];
export type RentBasis = 'asking' | 'cmhc';
export const rentLabel = { asking: 'Asking rent', cmhc: 'CMHC average rent' } as const;
export const MAX_AMOUNT = 1_000_000_000;
export const MAX_HOUSEHOLD = 6;

/** MBM non-shelter components that seed the recurring lines (shelter is excluded: rent is entered separately). */
export const MBM_LINES = [
  { id: 'food', metricId: 'cost_mbm_food', label: 'Food', component: 'food' },
  { id: 'clothing', metricId: 'cost_mbm_clothing', label: 'Clothing and footwear', component: 'clothing' },
  { id: 'transport', metricId: 'cost_mbm_transport', label: 'Transportation', component: 'transportation' },
  { id: 'communication', metricId: 'cost_mbm_communication', label: 'Phone and internet', component: 'communication services' },
  { id: 'other', metricId: 'cost_mbm_other', label: 'Other necessities', component: 'other necessities' },
] as const;

export const OWNER_LINES = [
  { id: 'mortgage', label: 'Mortgage payment' },
  { id: 'property_tax', label: 'Property tax' },
  { id: 'home_insurance', label: 'Home insurance' },
  { id: 'upkeep', label: 'Condo fees and maintenance' },
] as const;

export const TRANSPORT_LINES = [
  { id: 'transit', label: 'Public transit and other fares' },
  { id: 'car_payment', label: 'Car loan or lease' },
  { id: 'auto_insurance', label: 'Car insurance' },
  { id: 'driving', label: 'Fuel, parking and maintenance' },
] as const;

export const USER_LINES = [
  { id: 'utilities', label: 'Heat, electricity and water billed separately' },
  { id: 'childcare', label: 'Childcare' },
  { id: 'children', label: 'School and children’s activities' },
  { id: 'medical', label: 'Out-of-pocket medical and dental care' },
  { id: 'debt', label: 'Other debt payments' },
  { id: 'remittances', label: 'Money sent to family (remittances)' },
  { id: 'insurance', label: 'Insurance not listed elsewhere' },
  { id: 'other_monthly', label: 'Other monthly costs' },
] as const;

export const PURCHASE_LINES = [
  { id: 'down_payment', label: 'Down payment', hint: 'For a cash purchase, enter the entire purchase price here.' },
  { id: 'closing', label: 'Closing costs', hint: 'Include applicable taxes, legal fees and inspection costs.' },
] as const;

export const ONE_TIME_LINES = [
  { id: 'travel', label: 'Travel and moving', hint: 'Include flights and shipping your belongings.' },
  { id: 'temp_stay', label: 'Temporary accommodation', hint: 'Hotel or short-term rental before you move in.' },
  {
    id: 'deposit',
    label: 'Rent deposit',
    hint: 'Rules differ by province: some limit or prohibit deposits, others allow a damage deposit or last month’s rent. Check the tenancy rules where you are moving.',
  },
  { id: 'setup', label: 'Furniture and setup', hint: 'Bed, kitchen basics, winter clothing, phone plan activation.' },
  { id: 'fees', label: 'Fees', hint: 'Application, biometrics, credential assessment, licensing or medical exam fees you still have to pay.' },
  { id: 'other_once', label: 'Other one-time costs', hint: '' },
] as const;

export interface Scenario extends IncomePlan {
  buying: boolean;
  itemizedTransport: boolean;
  student: boolean;
  study: StudentInputs;
  placeId: string | null;
  household: number;
  unit: UnitType;
  rentBasis: RentBasis;
  childCount: number | null;
  secondNoc: string | null;
  autoDeposit: boolean;
  savings: number | null;
  noc: string | null;
  /** User-edited rent applies to one place, housing type and benchmark. */
  rent: { key: string; value: number } | null;
  /** User edits of MBM-seeded lines, by line id. Absent = use the estimate. */
  mbm: Record<string, number>;
  user: Record<string, number>;
  oneTime: Record<string, number>;
}

export const DEFAULT_SCENARIO: Scenario = {
  buying: false,
  itemizedTransport: false,
  student: false,
  study: DEFAULT_STUDENT,
  placeId: null,
  household: 1,
  unit: '1 bedroom',
  rentBasis: 'asking',
  income: null,
  incomeStartMonth: 1,
  taxYear: 2026,
  earners: [],
  rentChange: 0,
  payChange: 0,
  autoDeposit: false,
  childCount: null,
  secondNoc: null,
  savings: null,
  noc: null,
  rent: null,
  mbm: {},
  user: {},
  oneTime: {},
};

// Preserve existing listing overrides and keep them out of survey scenarios.
export const rentKey = (placeId: string | null, unit: string, basis: RentBasis = 'asking') =>
  `${placeId ?? ''}|${unit}${basis === 'cmhc' ? '|cmhc' : ''}`;

// ------------------------------------------------------------------ parsing

export type AmountParse = { value: number | null; error?: string };

/** Accept Canadian dollars in English or French notation, retaining at most two cents digits. */
export function parseAmount(raw: string): AmountParse {
  const input = raw.trim();
  if (!input) return { value: null };
  const text = input.startsWith('$') ? input.slice(1).trimStart() : input.replace(/\s*\$$/, '').trimEnd();
  if (text.startsWith('-')) return { value: null, error: 'Amounts can’t be negative.' };
  const english = /^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?|\.\d{1,2})$/;
  const french = /^(?:(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:,\d{1,2})?|,\d{1,2})$/;
  let canonical: string;
  if (english.test(text)) canonical = text.replace(/,/g, '');
  else if (french.test(text)) canonical = text.replace(/[ \u00a0\u202f]/g, '').replace(',', '.');
  else return { value: null, error: 'Enter an amount such as 1,250.50 or 1 250,50.' };
  const v = Number(canonical);
  if (v > MAX_AMOUNT) return { value: null, error: 'That number is too large (limit 1,000,000,000).' };
  return { value: v };
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_AMOUNT ? v : null);
const numRecord = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const n = num(x);
      if (n !== null && /^[a-z_]{1,24}$/.test(k)) out[k] = n;
    }
  return out;
};

const tuitionLevel = (v: unknown): TuitionLevel => v === 'graduate' || v === 'other' ? v : 'undergraduate';

function sanitizeStudent(raw: unknown, placeId: string | null): StudentInputs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STUDENT };
  const s = raw as Partial<StudentInputs>;
  const over = s.tuition;
  const validProvince = typeof over?.province === 'string' && /^(NL|PE|NS|NB|QC|ON|MB|SK|AB|BC|YT|NT|NU)$/.test(over.province);
  const city = over?.placeId ?? placeId;
  const value = num(over?.value);
  const level = tuitionLevel(s.level);
  return {
    level,
    tuition: over && validProvince && typeof city === 'string' && /^[a-z0-9-]{1,40}$/.test(city) && value !== null && ['undergraduate', 'graduate', 'other'].includes(over.level)
      ? { province: over.province, placeId: city, level: over.level, value } : null,
    biometrics: s.biometrics === 'none' || s.biometrics === 'individual' || s.biometrics === 'family' ? s.biometrics : 'unknown',
    reserve: s.reserve !== false,
    books: num(s.books),
    familySize: typeof s.familySize === 'number' && Number.isSafeInteger(s.familySize) && s.familySize > 0 ? s.familySize : null,
  };
}

const startMonth = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 12 ? v : 1;
const change = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= -100 && v <= 100 ? v : 0;
const occupation = (v: unknown) => typeof v === 'string' && /^\d{4,5}$/.test(v) ? v : null;

export function sanitizeScenario(raw: unknown): Scenario {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SCENARIO };
  const r = raw as Record<string, unknown>;
  const rent = r.rent as { key?: unknown; value?: unknown } | null | undefined;
  const rentVal = rent ? num(rent.value) : null;
  const placeId = typeof r.placeId === 'string' && /^[a-z0-9-]{1,40}$/.test(r.placeId) ? r.placeId : null;
  const household = typeof r.household === 'number' && Number.isInteger(r.household) && r.household >= 1 && r.household <= MAX_HOUSEHOLD ? r.household : 1;
  const childCount = typeof r.childCount === 'number' && Number.isInteger(r.childCount) && r.childCount >= 0 && r.childCount < household ? r.childCount : null;
  const adults = household - (childCount ?? 0);
  const earners = Array.isArray(r.earners) ? r.earners.slice(0, adults).map(e => ({
    gross: num(e?.gross), startMonth: startMonth(e?.startMonth),
  })) : [];
  return {
    buying: r.buying === true,
    itemizedTransport: r.itemizedTransport === true,
    student: r.student === true,
    study: sanitizeStudent(r.study, placeId),
    placeId,
    household, childCount, earners,
    autoDeposit: r.autoDeposit === true,
    taxYear: r.taxYear === 2027 ? 2027 : 2026,
    incomeStartMonth: startMonth(r.incomeStartMonth),
    payChange: change(r.payChange),
    rentChange: change(r.rentChange),
    unit: (UNIT_TYPES as readonly unknown[]).includes(r.unit) ? (r.unit as UnitType) : '1 bedroom',
    rentBasis: r.rentBasis === 'cmhc' ? 'cmhc' : 'asking',
    income: earners.length ? null : num(r.income),
    savings: num(r.savings),
    noc: occupation(r.noc),
    secondNoc: adults >= 2 ? occupation(r.secondNoc) : null,
    rent: rent && typeof rent.key === 'string' && rentVal !== null ? { key: rent.key, value: rentVal } : null,
    mbm: numRecord(r.mbm),
    user: numRecord(r.user),
    oneTime: numRecord(r.oneTime),
  };
}

// ------------------------------------------------------------------ local store

function readStored(): Scenario {
  try {
    const raw = window.localStorage.getItem(STORAGE.budget);
    return raw ? sanitizeScenario(JSON.parse(raw)) : { ...DEFAULT_SCENARIO };
  } catch {
    return { ...DEFAULT_SCENARIO };
  }
}

let current: Scenario = typeof window === 'undefined' ? { ...DEFAULT_SCENARIO } : readStored();
const listeners = new Set<() => void>();
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE.budget) {
      current = readStored();
      listeners.forEach((l) => l());
    }
  });

export const scenarioStore = {
  get: () => current,
  set(next: Scenario) {
    current = next;
    try {
      window.localStorage.setItem(STORAGE.budget, JSON.stringify(next));
    } catch {
      /* storage unavailable: the scenario lives in memory for this visit */
    }
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/** The stored scenario plus an updater (functional, so rapid typing never loses fields). */
export function useScenario(): [Scenario, (fn: (s: Scenario) => Scenario) => void] {
  const s = useSyncExternalStore(scenarioStore.subscribe, scenarioStore.get, scenarioStore.get);
  const update = useCallback((fn: (s: Scenario) => Scenario) => scenarioStore.set(fn(scenarioStore.get())), []);
  return [s, update];
}

// ------------------------------------------------------------------ share links

const SHARE_KEYS = ['buying', 'fares', 'scenario', 'hh', 'income', 'savings', 'rent'];
export const hasSharedNumbers = (p: URLSearchParams) => SHARE_KEYS.some((k) => p.has(k)) || [...p.keys()].some((k) => /^(m|u|o|st|fy)_/.test(k));

/** Remove every personal-number key (used after a shared link has been read). */
export const stripSharedNumbers = (p: URLSearchParams) => {
  for (const k of [...p.keys()]) if (SHARE_KEYS.includes(k) || /^(m|u|o|st|fy)_/.test(k)) p.delete(k);
};

/** Public context for ordinary navigation, including editing a Compare scenario locally. */
export function publicBudgetParams(s: Scenario): URLSearchParams {
  const p = new URLSearchParams();
  if (s.placeId) p.set('place', s.placeId);
  if (s.student) p.set('student', '1');
  p.set('unit', unitTypeSlug(s.unit));
  if (!s.buying) p.set('rentBasis', s.rentBasis);
  if (s.noc) p.set('noc', s.noc);
  return p;
}

/** Complete scenario for an explicitly requested share link. */
export function encodeScenario(s: Scenario, opts: { lines?: boolean; placeIds?: readonly string[] } = {}): URLSearchParams {
  const places = opts.placeIds ?? (s.placeId ? [s.placeId] : []);
  const rentPlace = !s.buying ? places.find(id => s.rent?.key === rentKey(id, s.unit, s.rentBasis)) : undefined;
  const unassignedRent = !opts.placeIds && !s.placeId && s.rent?.key === rentKey(null, s.unit, s.rentBasis);
  // Legacy shared rent is keyed to the public place. It may belong to a secondary Compare column.
  const placeId = rentPlace ?? (s.placeId && places.includes(s.placeId) ? s.placeId : places[0] ?? null);
  const p = publicBudgetParams({ ...s, placeId });
  p.set('scenario', '1');
  if (s.student) {
    const st = s.study;
    p.set('st_level', st.level);
    p.set('st_bio', st.biometrics);
    if (!st.reserve) p.set('st_reserve', '0');
    if (st.familySize !== null) p.set('st_family', String(st.familySize));
    if (opts.lines !== false) {
      if (st.books !== null) p.set('st_books', String(st.books));
      if (st.tuition && st.tuition.level === st.level && places.includes(st.tuition.placeId)) {
        p.set('st_tuition', String(st.tuition.value));
        p.set('st_geo', st.tuition.province);
        p.set('st_place', st.tuition.placeId);
        p.set('st_tuition_level', st.tuition.level);
      }
    }
  }
  p.set('hh', String(s.household));
  if (s.earners.length) {
    p.set('fy_year', String(s.taxYear));
    p.set('fy_gross', s.earners.map(e => e.gross ?? '').join(','));
    p.set('fy_start', s.earners.map(e => e.startMonth).join(','));
  } else if (s.income !== null) {
    p.set('income', String(s.income));
    p.set('fy_start', String(s.incomeStartMonth));
  }
  if (s.payChange) p.set('fy_pay', String(s.payChange));
  if (!s.buying && s.rentChange) p.set('fy_rent', String(s.rentChange));
  if (s.savings !== null) p.set('savings', String(s.savings));
  if (opts.lines !== false) {
    // Keep inactive alternatives private when sharing the current scenario.
    if (s.buying) p.set('buying', '1');
    else if (s.rent && (rentPlace || unassignedRent)) p.set('rent', String(s.rent.value));
    if (s.itemizedTransport) p.set('fares', '1');
    for (const { id } of MBM_LINES) {
      if (id === 'transport' && s.itemizedTransport) continue;
      if (s.mbm[id] !== undefined) p.set(`m_${id}`, String(s.mbm[id]));
    }
    for (const { id } of monthlyLines(s)) if (s.user[id] !== undefined) p.set(`u_${id}`, String(s.user[id]));
    for (const { id } of arrivalLines(s)) {
      if (id === 'deposit' && s.autoDeposit) p.set('fy_deposit', '1');
      else if (s.oneTime[id] !== undefined) p.set(`o_${id}`, String(s.oneTime[id]));
    }
  }
  return p;
}

const slugToUnit = (slug: string | null): UnitType | null => UNIT_TYPES.find((u) => unitTypeSlug(u) === slug) ?? null;

/** Finder accepts public housing choices only, never personal numbers from its URL. */
export function rentalSelection(p: URLSearchParams, base: Scenario) {
  const value = p.get('rentBasis');
  const rentBasis: RentBasis = value === 'cmhc' || value === 'asking' ? value : base.rentBasis;
  return { rentBasis, unit: slugToUnit(p.get('unit')) ?? base.unit };
}

/** Complete links (including legacy links carrying personal fields) start from
 * defaults. Ordinary place/unit/NOC navigation keeps this browser's scenario.
 */
export function decodeScenario(p: URLSearchParams, base: Scenario): Scenario {
  const shared = hasSharedNumbers(p);
  if (shared) base = DEFAULT_SCENARIO;
  const n = (k: string) => {
    const v = p.get(k);
    return v === null || v.trim() === '' ? null : num(Number(v));
  };
  const hh = Number(p.get('hh'));
  const { unit, rentBasis } = rentalSelection(p, base);
  const place = p.get('place') ?? base.placeId;
  const sub = (prefix: string) => {
    const out: Record<string, number> = {};
    for (const [k, v] of p.entries()) {
      if (!k.startsWith(prefix)) continue;
      const x = v.trim() === '' ? null : num(Number(v));
      if (x !== null) out[k.slice(prefix.length)] = x;
    }
    return out;
  };
  const rent = n('rent');
  const starts = p.get('fy_start')?.split(',', MAX_HOUSEHOLD) ?? [];
  const earners = p.get('fy_gross')?.split(',', MAX_HOUSEHOLD).map((v, i) => ({
    gross: v.trim() ? Number(v) : null, startMonth: Number(starts[i]),
  }));
  return sanitizeScenario({
    ...base,
    earners: earners ?? base.earners,
    incomeStartMonth: !earners && starts.length ? Number(starts[0]) : base.incomeStartMonth,
    taxYear: n('fy_year') ?? base.taxYear,
    autoDeposit: shared ? p.get('fy_deposit') === '1' : base.autoDeposit,
    payChange: Number(p.get('fy_pay') ?? base.payChange),
    rentChange: Number(p.get('fy_rent') ?? base.rentChange),
    buying: shared ? p.get('buying') === '1' : base.buying,
    itemizedTransport: shared ? p.get('fares') === '1' : base.itemizedTransport,
    student: p.has('student') ? p.get('student') === '1' : base.student,
    study: shared ? {
      level: p.get('st_level'), biometrics: p.get('st_bio'), reserve: p.get('st_reserve') !== '0',
      familySize: n('st_family'), books: n('st_books'),
      tuition: { province: p.get('st_geo'), placeId: p.get('st_place') ?? place, level: p.get('st_tuition_level'), value: n('st_tuition') },
    } : base.study,
    placeId: place,
    household: Number.isInteger(hh) && hh >= 1 && hh <= MAX_HOUSEHOLD ? hh : base.household,
    unit,
    rentBasis,
    income: p.has('income') ? n('income') : base.income,
    savings: p.has('savings') ? n('savings') : base.savings,
    noc: p.get('noc') ?? base.noc,
    rent: rent !== null ? { key: rentKey(place, unit, rentBasis), value: rent } : base.rent,
    mbm: { ...base.mbm, ...sub('m_') },
    user: { ...base.user, ...sub('u_') },
    oneTime: { ...base.oneTime, ...sub('o_') },
  });
}

// ------------------------------------------------------------------ building the model inputs

export interface RentInfo {
  unit: UnitType;
  basis: RentBasis;
  /** Observation from the selected series only. */
  sourced: Observation | null;
  missingWhy: string | null;
  /** Optional comparison, never used in the calculation. */
  reference: Observation | null;
  overridden: boolean;
  /** The rent actually used (sourced or the user's), or null if none. */
  value: number | null;
}

const hasValue = (o: Observation | undefined | null): o is Observation =>
  !!o && Number.isFinite(o.value) && !o.flags?.some(f => f === 'too_unreliable' || f === 'suppressed' || f === 'not_available');

function familyObs(core: CoreData, placeId: string, family: string, unit: UnitType): Observation | null {
  const m = core.metrics.find((x) => x.dims?.family === family && x.dims?.unitType === unit);
  return m ? (core.obsIndex.get(placeId)?.get(m.id) ?? null) : null;
}

export function rentArea(o: Observation): string {
  const name = cleanGeoName(o.geo.name);
  if (o.geo.level === 'cma_part') return name;
  return geoQualifier(o) ?? name + (o.geo.level === 'ca' ? ' CA' : ' CMA');
}

export function rentInfo(core: CoreData, place: Place | null, s: Scenario, useOverrides = true): RentInfo {
  const { unit, rentBasis: basis } = s;
  const over = useOverrides && s.rent?.key === rentKey(place?.id ?? null, unit, basis) ? s.rent.value : null;
  const asking = place && familyObs(core, place.id, 'rent_asking', unit);
  const survey = place && familyObs(core, place.id, 'rent_cmhc_avg', unit);
  const [selected, other] = basis === 'cmhc' ? [survey, asking] : [asking, survey];
  const sourced = hasValue(selected) ? selected : null;
  const missingWhy = sourced ? null
    : !place ? 'Choose a place or enter your own rent.'
    : basis === 'cmhc' && unit === 'Room' ? 'The CMHC apartment survey has no room series.'
    : selected?.flags?.includes('not_available') ? selected.note ?? 'No verified figure in this release.'
    : selected ? missingReason(selected.flags, selected.note)
    : 'No matching area and unit in this release.';
  return { unit, basis, sourced, missingWhy, reference: hasValue(other) ? other : null,
    overridden: over !== null, value: over ?? sourced?.value ?? null };
}

export interface MbmInfo {
  id: string;
  label: string;
  obs: Observation | null;
  /** Estimated monthly amount for the household, or null when there is no MBM value. */
  estimate: number | null;
}

export function mbmInfo(core: CoreData, place: Place | null, household: number): MbmInfo[] {
  return MBM_LINES.map((l) => {
    const o = place ? (core.obsIndex.get(place.id)?.get(l.metricId) ?? null) : null;
    return { id: l.id, label: l.label, obs: o, estimate: hasValue(o) ? mbmMonthly(o.value, household, o.referenceHouseholdSize ?? (place?.province === 'NU' ? 5 : 4)) : null };
  });
}

export function mbmRegionName(infos: MbmInfo[]): string | null {
  const g = infos.find((i) => i.obs)?.obs?.geo;
  return g ? cleanGeoName(g.name) : null;
}

export function mbmCaveat(infos: MbmInfo[], place: Place | null): string | null {
  if (infos.some(m => m.obs?.note?.includes('ASSUMPTION:'))) {
    return 'The basket region assigned to this place is an assumption. Check your local expenses.';
  }
  if (place?.province === 'NU') {
    return 'The Nunavut threshold includes Inuusiqattiarniq for Indigenous families. This budget excludes it. Add any applicable costs under Other monthly costs.';
  }
  return null;
}

export function mbmAssumption(region: string | null, household: number, referenceSize: number, period?: string): string {
  return `MBM ${period ?? ''} basket for ${region ?? 'the place’s basket region'}, from a ${referenceSize}-person reference household, scaled to ${household} ${household === 1 ? 'person' : 'people'} with the square-root scale. Housing is counted separately.`;
}

function monthlyLines(s: Scenario) {
  return [
    ...(s.buying ? OWNER_LINES : []),
    ...(s.itemizedTransport ? TRANSPORT_LINES : []),
    ...USER_LINES,
  ];
}

export function arrivalLines(s: Scenario) {
  return [
    ...(s.buying ? PURCHASE_LINES.map(l => ({ ...l, required: true })) : []),
    ...ONE_TIME_LINES.filter(l => !s.buying || l.id !== 'deposit').map(l => ({ ...l, required: false })),
  ];
}

export interface ScenarioModel {
  buying: boolean;
  inputs: BudgetInputs;
  result: BudgetResult;
  year: FirstYear | null;
  rent: RentInfo;
  mbm: MbmInfo[];
  study: ReturnType<typeof studentCosts> | null;
}

/** Turn a scenario into model inputs for one place. `useOverrides=false` = official-benchmark lines only (used by Compare). */
export function buildModel(core: CoreData, place: Place | null, s: Scenario, opts: { overrides?: boolean; studyRates?: StudentRates } = {}): ScenarioModel {
  const useOverrides = opts.overrides !== false;
  const rent = rentInfo(core, place, s, useOverrides);
  const mbm = mbmInfo(core, place, s.household);
  const recurring: BudgetLine[] = [];
  if (!s.buying) recurring.push({
    id: 'rent',
    label: 'Rent',
    amount: rent.value,
    origin: rent.overridden ? 'user' : 'sourced',
    sourceId: rent.overridden ? undefined : rent.sourced?.sourceId,
    period: rent.overridden ? undefined : rent.sourced?.period,
    note: rent.sourced && !rent.overridden ? `${rentLabel[rent.basis]}, ${rent.unit.toLowerCase()}` : undefined,
  });
  for (const m of mbm) {
    if (s.itemizedTransport && m.id === 'transport') continue;
    const over = useOverrides ? s.mbm[m.id] : undefined;
    recurring.push({
      id: m.id,
      label: m.label,
      required: true,
      amount: over ?? m.estimate,
      origin: over !== undefined ? 'user' : 'estimate',
      sourceId: m.obs?.sourceId,
      period: m.obs?.period,
    });
  }
  for (const u of monthlyLines(s)) {
    const v = s.user[u.id];
    const required = OWNER_LINES.some(l => l.id === u.id) || TRANSPORT_LINES.some(l => l.id === u.id);
    if (required || v !== undefined) recurring.push({ id: `user_${u.id}`, label: u.label, amount: v ?? null, required, origin: 'user' });
  }
  const oneTime: BudgetLine[] = [];
  for (const l of arrivalLines(s)) {
    if (l.id === 'deposit' && s.autoDeposit) {
      const amount = depositLimit(place?.province, rent.value);
      oneTime.push({ id: l.id, label: l.label, amount, required: true, origin: 'estimate' });
      continue;
    }
    const amount = s.oneTime[l.id];
    const required = l.required;
    if (required || amount !== undefined) oneTime.push({ id: l.id, label: l.label, amount: amount ?? null, required, origin: 'user' });
  }
  const study = s.student ? studentCosts(s.study, place?.province ?? null, s.household, opts.studyRates ?? studentRates(undefined, place?.province, s.study.level), place?.id ?? null) : null;
  if (study) {
    recurring.push(...study.recurring);
    oneTime.push(...study.oneTime);
  }
  const pay = monthlyPay(s, place?.province);
  const inputs: BudgetInputs = { takeHomeMonthly: takeHome(pay), savings: s.savings, recurring, oneTime };
  const result = computeBudget(inputs);
  const later = s.payChange ? monthlyPay(s, place?.province, true) : pay;
  const year = firstYear(result, s.buying ? 0 : rent.value ?? 0, s.rentChange, pay, later);
  return { buying: s.buying, inputs, result, year, rent, mbm, study };
}

/** Qualifier for an observation's geography (adds the MBM basket region). */
export function obsQualifier(o: Observation | null | undefined): string | null {
  const q = geoQualifier(o);
  if (q) return q;
  if (o?.geo.level === 'mbm_region') return `Basket region: ${cleanGeoName(o.geo.name)}`;
  return null;
}
