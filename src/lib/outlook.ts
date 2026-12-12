/**
 * Employment-outlook helpers: the five ESDC ratings, their colours and the lookup of a
 * place's rating (economic region first, province flagged as a fallback).
 *
 * Ratings are ESDC's own words. Colours run light to dark with the outlook, so the order is
 * never carried by colour alone: every swatch is printed next to its label.
 */
import type { GeoRef, Place } from '../types/contract';
import type { OutlookTable } from '../types/outlooks';
import { PALETTES, ramp } from './colors';
import { englishGeoName } from './format';

/** Ratings worst to best, as published. A layer value is the index + 1 (1..5). */
export const OUTLOOK_LABELS = ['Very limited', 'Limited', 'Moderate', 'Good', 'Very good'] as const;
export const OUTLOOK_COLORS: string[] = ramp([...PALETTES.better], OUTLOOK_LABELS.length);

export const outlookLabel = (index: number | null | undefined): string | null =>
  typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < OUTLOOK_LABELS.length ? OUTLOOK_LABELS[index] : null;

export interface OutlookCell {
  /** Key in the table's byNoc[noc] / geos. */
  key: string;
  geo: GeoRef;
  /** Index into the scale (0 = very limited). */
  rating: number;
  label: string;
  fallback: 'province' | null;
}

/** Where we looked for a rating: "the X economic region or Province", or just the name when the region is the whole province/territory. */
export function outlookWhere(place: Place): string {
  const er = place.geo.economicRegions[0];
  const erName = er ? englishGeoName(er.name) : null;
  const prov = englishGeoName(place.geo.province.name);
  return erName && erName !== prov ? `the ${erName} economic region or ${prov}` : prov;
}

export const LOW_EMPLOYMENT_NOTE = 'ESDC most often leaves a regional rating undetermined where employment in the occupation is low.';

/** Why a place has no rating. */
export const noOutlookReason = (place: Place) =>
  `There is no verified rating in this snapshot for this occupation in ${outlookWhere(place)}. ${LOW_EMPLOYMENT_NOTE} None is shown rather than a guess.`;

/** Rating for a place: its primary economic region, else its province (flagged), else null. */
export function lookupOutlook(table: OutlookTable, noc: string, place: Place): OutlookCell | null {
  const cells = table.byNoc[noc];
  if (!cells) return null;
  const er = place.geo.economicRegions[0];
  const tryKey = (key: string | undefined, level: GeoRef['level'], fallback: OutlookCell['fallback']): OutlookCell | null => {
    if (!key) return null;
    const rating = cells[key];
    const label = outlookLabel(rating);
    const geo = table.geos[key];
    if (label === null || !geo || geo.level !== level) return null;
    return { key, geo, rating, label, fallback };
  };
  return tryKey(er?.id, 'economic_region', null) ?? tryKey(place.province, 'province', 'province');
}
