/**
 * Map/list "layers": metrics with mapLayer:true grouped by category, metric
 * families collapsed into one entry (switching dims.unitType), plus the virtual
 * profession-wage layer built from wages.json.
 *
 * A layer is turned into one LayerDatum per place so the map, results list,
 * legend and tooltips all read the same, honest view of the data.
 */
import type { Flag, GeoRef, MetricCategory, MetricDef, Observation, Occupation, Place, Unit, WageTable } from '../types/contract';
import type { OutlookTable } from '../types/outlooks';
import { lookupOutlook, noOutlookReason } from './outlook';
import { cityRankingReason, comparisonKey } from './comparability';
import { cleanGeoName, englishGeoName, formatPeriod, geoQualifier, missingReason } from './format';

export const CATEGORY_ORDER: MetricCategory[] = ['housing', 'work', 'cost', 'immigration', 'study', 'climate', 'people', 'safety'];
export const CATEGORY_LABELS: Record<MetricCategory, string> = {
  study: 'Study',
  housing: 'Housing',
  work: 'Work',
  cost: 'Cost',
  immigration: 'Immigration',
  climate: 'Climate',
  people: 'People',
  safety: 'Safety',
};

/** Canonical order + short labels for dims.unitType (Canadian terms). */
export const UNIT_TYPE_ORDER = ['Room', 'Studio', '1 bedroom', '2 bedroom', '3 bedroom+'] as const;
export const ROOM_NOTE = 'A room is rented in a shared dwelling. A studio is a self-contained apartment.';
const UNIT_TYPE_SHORT: Record<string, string> = { Room: 'Room', Studio: 'Studio', '1 bedroom': '1 bed', '2 bedroom': '2 bed', '3 bedroom+': '3+ bed' };
const UNIT_TYPE_SLUG: Record<string, string> = { Room: 'room', Studio: 'studio', '1 bedroom': '1br', '2 bedroom': '2br', '3 bedroom+': '3br' };

const UNIT_TYPE_BUTTON: Record<string, string> = { Room: 'Room', Studio: 'Studio', '1 bedroom': '1', '2 bedroom': '2', '3 bedroom+': '3+' };

export const unitTypeShort = (t: string) => UNIT_TYPE_SHORT[t] ?? t;
/** Compact button label: Room / Studio / 1 / 2 / 3+. */
export const unitTypeButton = (t: string) => UNIT_TYPE_BUTTON[t] ?? t;

export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** dims.month -> 1..12 ('01', '1', 'jan', 'January' all work). */
export function monthIndex(m: string | undefined): number | null {
  if (!m) return null;
  const n = Number(m);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  const i = MONTHS_LONG.findIndex((x) => x.toLowerCase().startsWith(m.toLowerCase().slice(0, 3)));
  return i >= 0 ? i + 1 : null;
}
export const monthSlug = (n: number) => String(n).padStart(2, '0');
const MONTH_RE = new RegExp(`\\b(${MONTHS_LONG.join('|')}|${MONTHS_LONG.map((m) => m.slice(0, 3)).join('|')})\\b\\.?`, 'i');
export function unitTypeSlug(t: string): string {
  return UNIT_TYPE_SLUG[t] ?? t.toLowerCase().replace(/\+/g, 'plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Id of the virtual profession-wage layer (URL: ?metric=noc_wage&noc=21231). */
export const WAGE_LAYER_KEY = 'noc_wage';
/** Id of the virtual employment-outlook layer (URL: ?metric=noc_outlook&noc=21231). */
export const OUTLOOK_LAYER_KEY = 'noc_outlook';

export interface LayerEntry {
  /** URL value: the family id for families, otherwise the metric id. */
  key: string;
  label: string;
  category: MetricCategory;
  family?: string;
  /** Which dimension the variants differ by. */
  dim?: 'unitType' | 'month';
  /** Variants in canonical unit-type / month order (length 1 when not a family). */
  variants: MetricDef[];
}

export interface LayerCatalog {
  entries: LayerEntry[];
  byCategory: Map<MetricCategory, LayerEntry[]>;
  byKey: Map<string, LayerEntry>;
  entryOfMetric: Map<string, LayerEntry>;
}

function commonLabel(variants: MetricDef[], dim?: LayerEntry['dim']): string {
  if (dim === 'month') {
    const base = variants[0].label.replace(MONTH_RE, '').replace(/\s{2,}/g, ' ').replace(/^[\s,·–-]+|[\s,·–-]+$/g, '');
    return base ? base[0].toUpperCase() + base.slice(1) : variants[0].shortLabel;
  }
  if (variants.length === 1) {
    const m = variants[0];
    const t = m.dims?.unitType;
    if (t) return m.shortLabel.replace(new RegExp(`[,·–-]?\\s*(${escapeRe(t)}|${escapeRe(unitTypeShort(t))})\\s*$`, 'i'), '').trim() || m.shortLabel;
    return m.shortLabel;
  }
  const labels = variants.map((v) => v.shortLabel);
  let prefix = labels[0];
  for (const l of labels) while (!l.startsWith(prefix)) prefix = prefix.slice(0, -1);
  prefix = prefix.replace(/[\s,·–(-]+$/, '').trim();
  return prefix.length >= 3 ? prefix : variants[0].label;
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function unitOrder(t: string | undefined): number {
  const i = t ? UNIT_TYPE_ORDER.findIndex(unit => unit === t) : -1;
  return i === -1 ? 99 : i;
}

const housingLabels: Record<string, string> = {
  rent_asking_house_2br: 'Asking rent, house · 2 bedrooms',
  rent_asking_house_3br: 'Asking rent, house · 3+ bedrooms',
};

export function buildLayerCatalog(metrics: MetricDef[]): LayerCatalog {
  const entries: LayerEntry[] = [];
  const families = new Map<string, LayerEntry>();
  for (const m of metrics) {
    if (!m.mapLayer) continue;
    // Families switch dims.unitType (housing type) or dims.month; other dimensions stay separate layers.
    const fam = m.dims?.family && (m.dims.unitType || monthIndex(m.dims.month) !== null) ? m.dims.family : undefined;
    if (fam) {
      let e = families.get(fam);
      if (!e) {
        e = { key: fam, label: '', category: m.category, family: fam, variants: [] };
        families.set(fam, e);
        entries.push(e);
      }
      e.variants.push(m);
    } else entries.push({ key: m.id, label: housingLabels[m.id] ?? m.shortLabel, category: m.category, variants: [m] });
  }
  for (const e of families.values()) {
    e.dim = e.variants.some((v) => monthIndex(v.dims?.month) !== null) ? 'month' : 'unitType';
    e.variants.sort((a, b) =>
      e.dim === 'month'
        ? (monthIndex(a.dims?.month) ?? 99) - (monthIndex(b.dims?.month) ?? 99)
        : unitOrder(a.dims?.unitType) - unitOrder(b.dims?.unitType) || a.id.localeCompare(b.id),
    );
    e.label = commonLabel(e.variants, e.dim);
  }
  const byCategory = new Map<MetricCategory, LayerEntry[]>();
  for (const c of CATEGORY_ORDER) byCategory.set(c, []);
  for (const e of entries) {
    if (!byCategory.has(e.category)) byCategory.set(e.category, []);
    const group = byCategory.get(e.category)!;
    if (e.key === 'rent_asking') group.unshift(e);
    else group.push(e);
  }
  const entryOfMetric = new Map<string, LayerEntry>();
  for (const e of entries) for (const v of e.variants) entryOfMetric.set(v.id, e);
  return { entries, byCategory, byKey: new Map(entries.map((e) => [e.key, e])), entryOfMetric };
}

/** Prefer census coverage. Standalone catalogs may only include core metrics. */
export function defaultLayerKey(catalog: LayerCatalog): string | null {
  if (catalog.byKey.has('municipal_population')) return 'municipal_population';
  const rent = catalog.entryOfMetric.get('rent_asking_1br');
  if (rent) return rent.key;
  return catalog.byCategory.get('housing')?.[0]?.key ?? catalog.entries[0]?.key ?? null;
}

export interface ResolvedLayer {
  entry: LayerEntry | null;
  metric: MetricDef | null;
  unitType?: string;
  /** 1..12 for month families. */
  month?: number;
}

/**
 * Pick the variant: unit-type slug for unit families (fallback 1 bedroom), month
 * ('01'..'12') for month families (fallback January), else the first.
 */
export function pickVariant(entry: LayerEntry, unitSlug: string | null | undefined, monthParam?: string | null): MetricDef {
  if (entry.dim === 'month') {
    const want = monthIndex(monthParam ?? undefined);
    return (want && entry.variants.find((v) => monthIndex(v.dims?.month) === want)) || entry.variants[0];
  }
  const bySlug = unitSlug ? entry.variants.find((v) => v.dims?.unitType && unitTypeSlug(v.dims.unitType) === unitSlug) : undefined;
  return bySlug ?? entry.variants.find((v) => v.dims?.unitType === '1 bedroom') ?? entry.variants[0];
}

/**
 * Resolve ?metric= & ?unit= to a catalog entry and metric. `metric` may be a
 * family id ('rent_asking') or a concrete metric id ('rent_asking_2br', e.g. from
 * an Insight finding). Unknown values fall back to the default layer.
 */
export function resolveLayer(catalog: LayerCatalog, metricParam: string | null, unitParam: string | null, monthParam: string | null = null): ResolvedLayer {
  let entry = metricParam ? catalog.byKey.get(metricParam) : undefined;
  let metric: MetricDef | undefined;
  if (entry) metric = pickVariant(entry, unitParam, monthParam);
  else if (metricParam && catalog.entryOfMetric.has(metricParam)) {
    entry = catalog.entryOfMetric.get(metricParam)!;
    const wantsVariant = entry.family && ((entry.dim === 'unitType' && unitParam) || (entry.dim === 'month' && monthParam));
    metric = wantsVariant ? pickVariant(entry, unitParam, monthParam) : entry.variants.find((v) => v.id === metricParam);
  }
  if (!entry || !metric) {
    const key = defaultLayerKey(catalog);
    entry = key ? catalog.byKey.get(key) : undefined;
    metric = entry ? pickVariant(entry, unitParam, monthParam) : undefined;
  }
  return { entry: entry ?? null, metric: metric ?? null, unitType: metric?.dims?.unitType, month: monthIndex(metric?.dims?.month) ?? undefined };
}

/** The asking-rent family used by the rent-share calculation (dims.family with unit types, monthly dollars). */
export function rentFamily(catalog: LayerCatalog): LayerEntry | null {
  const preferred = catalog.byKey.get('rent_asking');
  if (preferred?.dim === 'unitType') return preferred;
  return catalog.entries.find((e) => e.dim === 'unitType' && e.category === 'housing' && e.variants[0]?.unit === 'CAD_month') ?? null;
}

// ------------------------------------------------------------------ per-place layer data

export type DatumStatus = 'ok' | 'other_period' | 'not_comparable' | 'missing';

export interface LayerDatum {
  placeId: string;
  /** Underlying observation (synthesised for the wage layer). */
  obs: Observation | null;
  /** Comparable value: used for colour, bars and ranking. null when missing / not comparable. */
  value: number | null;
  /** Value to print (may be non-comparable, e.g. an annual wage on an hourly layer). */
  shown: number | null;
  shownUnit: Unit;
  status: DatumStatus;
  period: string | null;
  /** Geography qualifier ('Economic region: …', 'Province-wide value', …). */
  qualifier: string | null;
  /** Why the value is missing or not comparable. */
  reason: string | null;
  flags: Flag[];
  /** Low / high range (wages). */
  range?: [number | null, number | null];
  /** Reproducible calculation, for derived layers (labelled CALCULATION in the UI). */
  calc?: string;
  /** National rank among comparable values for the layer's main period (1 = first in the default order). */
  rank?: number;
  comparisonKey?: string;
  showStudyContext?: boolean;
}

export interface LayerData {
  metric: MetricDef;
  data: Map<string, LayerDatum>;
  /** The period most places share (ties -> latest). Only these values are ranked. */
  primaryPeriod: string | null;
  periods: { period: string; count: number }[];
  counts: { ok: number; otherPeriod: number; notComparable: number; missing: number; total: number; ranked: number; partial: number; hollow: number };
  sourceIds: string[];
  /** Extra caveat for the legend (e.g. annual wages on an hourly layer). */
  caveat?: string;
  /** Derived layer: the legend and drawer label it CALCULATION and show this assumption. */
  calculation?: string;
  /** Measurement dates shown alongside rate comparisons. */
  measurementNote?: string;
}

/** A partial school-location flow has a measured lower bound, displayed with a dashed outline. */
export function mapValue(datum?: LayerDatum): number | null {
  if (datum?.flags.includes('partial_coverage')) return datum.shown;
  // Include measured school markers across the directory. Different boundaries remain outside the ranking.
  if (datum?.showStudyContext) return datum.shown;
  return datum?.value ?? null;
}

/** Default "best-first" order: lowest first when higher is worse, otherwise highest first. */
export const defaultAscending = (m: Pick<MetricDef, 'higherIs'>) => m.higherIs === 'worse';

function finalize(metric: MetricDef, data: Map<string, LayerDatum>, caveat?: string, calculation?: string): LayerData {
  const cohorts = new Map<string, number>();
  for (const d of data.values()) if (d.status === 'ok' && d.value !== null && d.comparisonKey)
    cohorts.set(d.comparisonKey, (cohorts.get(d.comparisonKey) ?? 0) + 1);
  const mainCohort = [...cohorts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  for (const d of data.values()) if (d.status === 'ok' && d.comparisonKey !== mainCohort) {
    d.status = 'not_comparable';
    d.value = null;
    d.reason = 'Different geography or methodology — shown but not ranked';
    if (metric.category === 'study') d.showStudyContext = true;
  }
  const periodCount = new Map<string, number>();
  for (const d of data.values()) if (d.value !== null && d.period) periodCount.set(d.period, (periodCount.get(d.period) ?? 0) + 1);
  const periods = [...periodCount.entries()].map(([period, count]) => ({ period, count })).sort((a, b) => b.count - a.count || (a.period < b.period ? 1 : -1));
  const primaryPeriod = periods[0]?.period ?? null;
  for (const d of data.values()) if (d.status === 'ok' && d.period !== primaryPeriod) {
    d.status = 'other_period';
    d.value = null;
    d.reason = `Different period (${formatPeriod(d.period, metric.periodType)}) — shown but not ranked`;
  }
  const ranked = [...data.values()].filter((d) => d.status === 'ok' && d.value !== null);
  const asc = defaultAscending(metric);
  ranked.sort((a, b) => (asc ? a.value! - b.value! : b.value! - a.value!));
  let prev: number | null = null;
  let rank = 0;
  ranked.forEach((d, i) => {
    if (d.value !== prev) rank = i + 1;
    d.rank = rank;
    prev = d.value;
  });
  const counts = { ok: 0, otherPeriod: 0, notComparable: 0, missing: 0, total: data.size, ranked: ranked.length, partial: 0, hollow: 0 };
  for (const d of data.values()) {
    if (mapValue(d) === null) counts.hollow++;
    else if (d.flags.includes('partial_coverage')) counts.partial++;
    if (d.status === 'ok') counts.ok++;
    else if (d.status === 'other_period') counts.otherPeriod++;
    else if (d.status === 'not_comparable') counts.notComparable++;
    else counts.missing++;
  }
  periods.sort((a, b) => (a.period < b.period ? 1 : -1));
  const sourceIds = [...new Set([...metric.sourceIds, ...[...data.values()].map((d) => d.obs?.sourceId).filter((s): s is string => !!s)])];
  return { metric, data, primaryPeriod, periods, counts, sourceIds, caveat, calculation };
}

/** Build layer data for a real metric from obsIndex (latest observation per place). */
export function buildMetricLayer(metric: MetricDef, places: Place[], obsIndex: Map<string, Map<string, Observation>>): LayerData {
  const data = new Map<string, LayerDatum>();
  for (const p of places) {
    const o = obsIndex.get(p.id)?.get(metric.id) ?? null;
    const flags = o?.flags ?? [];
    const hasValue = o !== null && o.value !== null && !flags.includes('too_unreliable');
    const reason = hasValue ? cityRankingReason(o!, p, metric) : null;
    data.set(p.id, {
      comparisonKey: o ? comparisonKey(metric, o) : undefined,
      placeId: p.id,
      obs: o,
      value: hasValue && !reason ? o!.value : null,
      shown: hasValue ? o!.value : null,
      range: o?.bounds ? [o.bounds.low, o.bounds.high] : undefined,
      shownUnit: metric.unit,
      status: hasValue ? reason ? 'not_comparable' : 'ok' : 'missing',
      period: o?.period ?? null,
      qualifier: flags.includes('partial_coverage') ? ['Partial school-location coverage', geoQualifier(o)].filter(Boolean).join(' · ') : geoQualifier(o),
      reason: hasValue ? reason : o ? missingReason(flags, o.note) : 'No observation for this place in the current snapshot',
      flags,
    });
  }
  const layer = finalize(metric, data);
  if (metric.id.startsWith('jvws_')) {
    layer.caveat = 'Job vacancies and offered wages cover economic regions. Places in one region share its estimate. Pooled areas are excluded.';
    for (const datum of data.values()) delete datum.rank;
    layer.counts.ranked = 0;
  }
  if (metric.geoLevel === 'health_region') {
    layer.caveat = 'Markers show the health region serving the principal municipality. Several places can share a region. Survey intervals can overlap.';
    for (const datum of data.values()) delete datum.rank;
    layer.counts.ranked = 0;
  }
  if (metric.geoLevel === 'station') layer.caveat = 'Values compare reference stations. Stations can be outside the city or shared by several places.';
  if (metric.geoLevel === 'province') layer.caveat = 'Values compare provinces. Places in the same province share one result.';
  if (metric.category === 'safety') {
    // Several places can share one UCR geography. Avoid city ranks for regional figures.
    for (const datum of layer.data.values()) delete datum.rank;
    layer.counts.ranked = 0;
    layer.measurementNote = metric.basis;
    layer.caveat = metric.geoLevel === 'policing_cma'
      ? 'Policing CMA boundaries can differ from census boundaries. Ottawa and Gatineau share one CMA. Possible undercounts are shown without colour.'
      : 'Province or territory totals apply to all markers in the same jurisdiction.';
  } else if (metric.id === 'study_dli_pgwp_count') {
    layer.caveat = 'Each marker counts listed schools in its stated area. Municipalities and metro areas differ in size. Only the largest comparable group is ranked. Verify the specific program and campus with IRCC.';
  }
  if (metric.id === 'study_permits_per_1000') {
    const populationYears = new Set<string>();
    const directoryDates = new Set<string>();
    for (const d of data.values()) {
      const o = d.obs;
      if (o?.population?.value != null && o.population.period) populationYears.add(o.population.period);
      if (o?.directoryDate) directoryDates.add(o.directoryDate);
    }
    const years = [...populationYears].sort().join(', ');
    const dates = [...directoryDates].sort().join(', ');
    layer.measurementNote = [
      years && `Population estimates for July 1, ${years}.`,
      dates && `Campus locations from the DLI directory dated ${dates} are applied to all years.`,
    ].filter(Boolean).join(' ');
    layer.caveat = 'Colour shows the lower bound at matched schools in the stated area. Only the largest comparable geography group is ranked. Dashed markers indicate partial ranges outside the ranking.';
  }
  return layer;
}

// ------------------------------------------------------------------ profession wages

/** Key in byNoc[noc] for a geography: direct key match first, then via the geos dictionary. */
function pickKey(table: WageTable, cells: WageTable['byNoc'][string], level: GeoRef['level'], ids: string[]): string | null {
  for (const id of ids) if (id && cells[id] && (!table.geos[id] || table.geos[id].level === level)) return id;
  for (const [key, g] of Object.entries(table.geos)) if (g.level === level && ids.includes(g.id) && cells[key]) return key;
  return null;
}

export interface WageCell {
  key: string;
  geo: GeoRef;
  low: number | null;
  median: number | null;
  high: number | null;
  annual: boolean;
  fallback: 'province' | null;
  referencePeriod: string | null;
  methodology: string | null;
}

/** Wage cell for a place: primary economic region, else the province (flagged). */
export function lookupWage(table: WageTable, noc: string, place: Place): WageCell | null {
  const cells = table.byNoc[noc];
  if (!cells) return null;
  const er = place.geo.economicRegions[0];
  const erKey = er ? pickKey(table, cells, 'economic_region', [er.id]) : null;
  const erCell = erKey ? cells[erKey] : undefined;
  if (erKey && erCell && erCell[1] !== null) {
    return { key: erKey, geo: table.geos[erKey] ?? er, low: erCell[0], median: erCell[1], high: erCell[2], annual: erCell[3] === 1, fallback: null, referencePeriod: table.metadata?.[noc]?.[erKey]?.referencePeriod ?? null, methodology: table.metadata?.[noc]?.[erKey]?.methodology ?? null };
  }
  const prKey = pickKey(table, cells, 'province', [place.province, place.geo.province.id]);
  const prCell = prKey ? cells[prKey] : undefined;
  if (prKey && prCell && prCell[1] !== null) {
    return { key: prKey, geo: table.geos[prKey] ?? place.geo.province, low: prCell[0], median: prCell[1], high: prCell[2], annual: prCell[3] === 1, fallback: 'province', referencePeriod: table.metadata?.[noc]?.[prKey]?.referencePeriod ?? null, methodology: table.metadata?.[noc]?.[prKey]?.methodology ?? null };
  }
  return null;
}

/** Synthesised MetricDef for the profession layer. */
export function wageMetric(occupation: Pick<Occupation, 'noc' | 'title'>, table: WageTable, annual: boolean): MetricDef {
  return {
    id: WAGE_LAYER_KEY,
    label: `Median wage: ${occupation.title}`,
    shortLabel: 'Median wage',
    category: 'work',
    unit: annual ? 'CAD_year' : 'CAD_hour',
    decimals: annual ? 0 : 2,
    higherIs: 'better',
    description: `Median ${annual ? 'annual' : 'hourly'} wage of people employed as ${occupation.title.toLowerCase()} (NOC ${occupation.noc}) in each place's main economic region. These are wages of employed workers, not advertised pay.`,
    basis: 'gross wages of employed workers',
    geoLevel: 'economic_region',
    periodType: 'period',
    sourceIds: [table.sourceId],
    mapLayer: true,
    dims: { noc: occupation.noc },
  };
}

export function buildWageLayer(table: WageTable, occupation: Pick<Occupation, 'noc' | 'title'>, places: Place[]): LayerData {
  const period = 'Not recorded';
  const cells = new Map<string, WageCell | null>();
  let annualCount = 0;
  let hourlyCount = 0;
  for (const p of places) {
    const c = lookupWage(table, occupation.noc, p);
    cells.set(p.id, c);
    if (c) c.annual ? annualCount++ : hourlyCount++;
  }
  const annualLayer = annualCount > hourlyCount;
  const metric = wageMetric(occupation, table, annualLayer);
  const data = new Map<string, LayerDatum>();
  let mixed = 0;
  for (const p of places) {
    const c = cells.get(p.id) ?? null;
    const er = p.geo.economicRegions[0];
    if (!c) {
      const o: Observation = {
        placeId: p.id,
        metricId: WAGE_LAYER_KEY,
        value: null,
        period: period,
        geo: er ?? p.geo.province,
        sourceId: table.sourceId,
        flags: ['not_available'],
      };
      data.set(p.id, {
        placeId: p.id,
        obs: o,
        value: null,
        shown: null,
        shownUnit: metric.unit,
        status: 'missing',
        period: period,
        qualifier: er ? `Economic region: ${cleanGeoName(er.name)}` : null,
        reason: er
          ? `This snapshot has no verified median wage for this occupation in ${cleanGeoName(er.name)} or ${p.geo.province.name}`
          : `No economic region is linked to ${p.name}. No provincial or territorial median is available for this occupation in ${p.geo.province.name}.`,
        flags: ['not_available'],
      });
      continue;
    }
    const flags: Flag[] = [c.fallback === 'province' ? 'provincial_value' : 'regional_value'];
    if (c.annual) flags.push('annual_wage');
    const o: Observation = { placeId: p.id, metricId: WAGE_LAYER_KEY, value: c.median, period: c.referencePeriod ?? 'Not recorded', geo: c.geo, sourceId: table.sourceId, flags, methodology: c.methodology ?? undefined };
    const comparable = false; // ER/province wages are context, never city rankings.
    if (c.annual !== annualLayer) mixed++;
    data.set(p.id, {
      placeId: p.id,
      obs: o,
      value: comparable ? c.median : null,
      shown: c.median,
      shownUnit: c.annual ? 'CAD_year' : 'CAD_hour',
      status: comparable ? 'ok' : 'not_comparable',
      period: c.referencePeriod,
      comparisonKey: comparisonKey(metric, o),
      qualifier:
        c.fallback === 'province'
          ? `Province-wide value (${cleanGeoName(c.geo.name)}) — ${er ? 'no economic-region wage in this snapshot' : 'no regional match'} · ${c.methodology ?? 'Method not recorded'}`
          : `Economic region: ${cleanGeoName(c.geo.name)} · ${c.methodology ?? 'Method not recorded'}`,
      reason: !c.referencePeriod || !c.methodology ? 'Per-record reference period or methodology is not recorded — not ranked' : 'Regional wage context — not ranked as a city value',
      flags,
      range: [c.low, c.high],
    });
  }
  const notes: string[] = [];
  if (mixed) notes.push(`${mixed} ${mixed === 1 ? 'place is' : 'places are'} published on a different wage basis and not coloured.`);
  notes.push('Regional wages are shown as context, not city ranks. Reference periods and methods vary by record.');
  const caveat = notes.length ? notes.join(' ') : undefined;
  return finalize(metric, data, caveat);
}

// ------------------------------------------------------------------ profession employment outlook

export function outlookMetric(occupation: Pick<Occupation, 'noc' | 'title'>, table: Pick<OutlookTable, 'sourceId'>): MetricDef {
  return {
    id: OUTLOOK_LAYER_KEY,
    label: `Employment outlook: ${occupation.title}`,
    shortLabel: 'Employment outlook',
    category: 'work',
    unit: 'rating',
    decimals: 0,
    higherIs: 'better',
    description: `ESDC's 3-year employment outlook for ${occupation.title.toLowerCase()} (NOC ${occupation.noc}) in each place's main economic region, from very limited to very good. It is an assessment of prospects, not a count of openings or a guarantee of work.`,
    basis: 'ESDC rating for the economic region',
    geoLevel: 'economic_region',
    periodType: 'period',
    sourceIds: [table.sourceId],
    mapLayer: true,
    dims: { noc: occupation.noc },
  };
}

/**
 * One datum per place. An economic-region rating is coloured; a province-wide rating that stands in
 * for an unrated region is shown but not coloured; "Undetermined" / no row is missing.
 */
export function buildOutlookLayer(table: OutlookTable, occupation: Pick<Occupation, 'noc' | 'title'>, places: Place[]): LayerData {
  const metric = outlookMetric(occupation, table);
  const data = new Map<string, LayerDatum>();
  for (const p of places) {
    const c = lookupOutlook(table, occupation.noc, p);
    const er = p.geo.economicRegions[0];
    if (!c) {
      data.set(p.id, {
        placeId: p.id,
        obs: { placeId: p.id, metricId: OUTLOOK_LAYER_KEY, value: null, period: table.edition, geo: er ?? p.geo.province, sourceId: table.sourceId, flags: ['not_available'] },
        value: null,
        shown: null,
        shownUnit: 'rating',
        status: 'missing',
        period: table.edition,
        qualifier: er ? `Economic region: ${englishGeoName(er.name)}` : null,
        reason: noOutlookReason(p),
        flags: ['not_available'],
      });
      continue;
    }
    const province = c.fallback === 'province';
    const flags: Flag[] = [province ? 'provincial_value' : 'regional_value'];
    const o: Observation = { placeId: p.id, metricId: OUTLOOK_LAYER_KEY, value: c.rating + 1, period: table.edition, geo: c.geo, sourceId: table.sourceId, flags };
    data.set(p.id, {
      placeId: p.id,
      obs: o,
      value: province ? null : c.rating + 1,
      shown: c.rating + 1,
      shownUnit: 'rating',
      status: province ? 'not_comparable' : 'ok',
      period: table.edition,
      comparisonKey: comparisonKey(metric, o),
      qualifier: province
        ? `Province-wide rating (${englishGeoName(c.geo.name)}) — no economic-region rating in this snapshot`
        : `Economic region: ${englishGeoName(c.geo.name)}`,
      reason: province ? `Province-wide ratings may differ from local conditions. The map uses colour only for verified regional ratings.` : null,
      flags,
    });
  }
  // Ratings are ordered steps shared by many places: ranking them would imply differences that do not exist.
  const layer = finalize(metric, data, 'Ratings describe economic regions, not cities. Darker colour = better outlook. “Undetermined” ratings are shown as missing.');
  for (const d of layer.data.values()) delete d.rank;
  layer.counts.ranked = 0;
  return layer;
}

/**
 * Key observations for a place profile/drawer: one per category in category
 * order (then a second pass), skipping excluded metric ids. Map layers first.
 */
export function keyObservations(
  placeId: string,
  metrics: MetricDef[],
  obsIndex: Map<string, Map<string, Observation>>,
  opts: { exclude?: string[]; limit?: number; preferUnitType?: string } = {},
): { metric: MetricDef; obs: Observation }[] {
  const limit = opts.limit ?? 6;
  const exclude = new Set(opts.exclude ?? []);
  const byPlace = obsIndex.get(placeId);
  if (!byPlace) return [];
  const families = new Set<string>();
  const candidates = new Map<MetricCategory, { metric: MetricDef; obs: Observation }[]>();
  const sorted = [...metrics].sort((a, b) => Number(!!b.mapLayer) - Number(!!a.mapLayer));
  for (const m of sorted) {
    if (exclude.has(m.id)) continue;
    const o = byPlace.get(m.id);
    if (!o) continue;
    const fam = m.dims?.family;
    if (fam) {
      if (families.has(fam)) continue;
      const preferred = opts.preferUnitType ?? '1 bedroom';
      const sibling = metrics.find((x) => x.dims?.family === fam && x.dims?.unitType === preferred && byPlace.has(x.id) && !exclude.has(x.id));
      if (sibling && sibling.id !== m.id) {
        families.add(fam);
        const list = candidates.get(sibling.category) ?? [];
        list.push({ metric: sibling, obs: byPlace.get(sibling.id)! });
        candidates.set(sibling.category, list);
        continue;
      }
      families.add(fam);
    }
    const list = candidates.get(m.category) ?? [];
    list.push({ metric: m, obs: o });
    candidates.set(m.category, list);
  }
  const out: { metric: MetricDef; obs: Observation }[] = [];
  for (let pass = 0; pass < 3 && out.length < limit; pass++)
    for (const c of CATEGORY_ORDER) {
      const item = candidates.get(c)?.[pass];
      if (item && out.length < limit) out.push(item);
    }
  return out;
}

// ------------------------------------------------------------------ rent as share of gross pay (calculation)

/** Id of the virtual calculation layer (URL: ?metric=rent_share&noc=31301&unit=1br). */
export const RENT_SHARE_KEY = 'rent_share';
/** Paid hours per week assumed when turning an hourly median into monthly gross pay. */
export const HOURS_PER_WEEK = 37.5;
export const monthlyFromHourly = (hourly: number) => (hourly * HOURS_PER_WEEK * 52) / 12;

export function rentShareMetric(occupation: Pick<Occupation, 'noc' | 'title'>, rent: MetricDef, wageSourceId: string): MetricDef {
  const unitType = rent.dims?.unitType;
  const benchmark = rent.dims?.family === 'rent_cmhc_avg' ? 'CMHC average rent' : 'Asking rent';
  const rental = unitType === 'Room' ? 'one room in a shared dwelling' : unitType ? `a ${unitType.toLowerCase()} unit` : 'a unit';
  return {
    id: RENT_SHARE_KEY,
    label: `Rent as share of gross pay: ${occupation.title}`,
    shortLabel: 'Rent ÷ gross pay',
    category: 'housing',
    unit: 'percent',
    decimals: 0,
    higherIs: 'worse',
    description: `${benchmark} for ${rental} divided by gross monthly pay at the median wage for ${occupation.title.toLowerCase()} (hourly median × ${HOURS_PER_WEEK} h × 52 weeks ÷ 12). Gross pay before tax and deductions.`,
    basis: `${benchmark} ÷ gross monthly median wage, ${HOURS_PER_WEEK} paid hours a week`,
    geoLevel: 'cma',
    periodType: rent.periodType,
    sourceIds: [...rent.sourceIds, wageSourceId].filter(Boolean),
    comparabilityNote: 'Rent and wage reference periods differ; the wage describes the economic region.',
    mapLayer: true,
    dims: { noc: occupation.noc, ...(unitType ? { unitType } : {}) },
  };
}

const money = (v: number, d = 0) => `$${v.toLocaleString('en-CA', { minimumFractionDigits: d, maximumFractionDigits: d })}`;

/**
 * Rent ÷ gross monthly pay for one occupation, per place. Missing when either
 * input is missing. Hourly medians become monthly at HOURS_PER_WEEK; annual cells ÷ 12.
 */
export function buildRentShareLayer(rent: LayerData, wage: LayerData, occupation: Pick<Occupation, 'noc' | 'title'>, places: Place[]): LayerData {
  const metric = rentShareMetric(occupation, rent.metric, wage.metric.sourceIds[0] ?? '');
  const data = new Map<string, LayerDatum>();
  for (const p of places) {
    const r = rent.data.get(p.id);
    const w = wage.data.get(p.id);
    const rentVal = r?.shown ?? null;
    const wageVal = w?.shown ?? null;
    const flags = [...new Set([...(r?.flags ?? []), ...(w?.flags ?? [])])].filter((f) => f !== 'not_available' && f !== 'annual_wage') as Flag[];
    if (rentVal === null || wageVal === null || !r?.obs || !w) {
      const what = rentVal === null && wageVal === null ? 'rent or wage' : rentVal === null ? 'rent' : 'wage';
      const why = rentVal === null ? r?.reason : w?.reason;
      data.set(p.id, {
        placeId: p.id,
        obs: r?.obs ? { ...r.obs, metricId: RENT_SHARE_KEY, value: null, flags: ['not_available'] } : null,
        value: null,
        shown: null,
        shownUnit: 'percent',
        status: 'missing',
        period: r?.period ?? null,
        qualifier: null,
        reason: `Needs both inputs — no ${what} value${why ? ` (${why.replace(/\.$/, '')})` : ''}`,
        flags: ['not_available'],
      });
      continue;
    }
    const annual = w.shownUnit === 'CAD_year';
    const monthly = annual ? wageVal / 12 : monthlyFromHourly(wageVal);
    const share = (rentVal / monthly) * 100;
    const calc = annual
      ? `${money(rentVal)}/mo ÷ (${money(wageVal)}/yr ÷ 12 = ${money(monthly)}/mo) = ${share.toFixed(1)}%`
      : `${money(rentVal)}/mo ÷ (${money(wageVal, 2)}/hr × ${HOURS_PER_WEEK} h × 52 ÷ 12 = ${money(monthly)}/mo) = ${share.toFixed(1)}%`;
    data.set(p.id, {
      placeId: p.id,
      obs: { ...r.obs, metricId: RENT_SHARE_KEY, value: share, flags, note: calc },
      comparisonKey: `${r.comparisonKey}|${w.comparisonKey}|${w.period}|${w.shownUnit}`,
      value: null,
      shown: share,
      shownUnit: 'percent',
      status: 'not_comparable',
      period: r.period,
      qualifier: [r.qualifier && `Rent — ${r.qualifier}`, w.qualifier && `Wage — ${w.qualifier}`].filter(Boolean).join(' · ') || null,
      reason: `Calculation uses wages (${w.period ?? 'period not recorded'}) and ${rent.metric.dims?.family === 'rent_cmhc_avg' ? 'CMHC average rent' : 'asking rent'} (${r.period}). Geographic coverage varies. Excluded from city rankings.`,
      flags,
      calc,
    });
  }
  return finalize(metric, data, undefined, `Calculation · gross pay at ${HOURS_PER_WEEK} h a week, before tax — not take-home`);
}
