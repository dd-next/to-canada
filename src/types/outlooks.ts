import type { GeoRef } from './contract';

export interface OutlookScaleStep {
  id: string;
  /** Rating exactly as ESDC publishes it, e.g. 'Very good'. */
  label: string;
}

/**
 * public/data/outlooks.json: ESDC / Job Bank 3-year employment outlooks.
 * A cell is the 0-based index into `scale` (worst to best). A missing cell means ESDC
 * published "Undetermined" (or no row); it is never zero-filled.
 */
export interface OutlookTable {
  sourceId: string;
  /** Outlook period, e.g. '2025-2027'. */
  edition: string;
  /** Latest / earliest row release date (ISO). Rows are released over a few weeks. */
  released: string | null;
  releasedFrom: string | null;
  scale: OutlookScaleStep[];
  /** Geographies used as keys below: economic-region codes and province codes. */
  geos: Record<string, GeoRef>;
  /** byNoc[noc][geoKey] = rating index into `scale` */
  byNoc: Record<string, Record<string, number>>;
}
