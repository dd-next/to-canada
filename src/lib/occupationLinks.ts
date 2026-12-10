/**
 * Curated links from Jobs-page collections to one NOC 2021 unit group.
 *
 * Only a collection whose postings are clearly ONE occupation is listed, with the official NOC
 * title (checked against occupations.json, which is built from Statistics Canada's NOC 2021 V1.0).
 *
 * Mapped:
 *   field "ece" (Early childhood educators & assistants; BrightPath, Early Childhood Educators of BC)
 *     -> NOC 42202 Early childhood educators and assistants.
 *
 * Licensing badges (src/lib/regulation.ts regulationTarget) use a narrower, per-posting mapping: ECE field postings -> 42202;
 * SNDL store roles (keyholder, store supervisor/manager) -> 64100 cannabis-retail-store-worker; titles naming a behaviour
 * analyst or BCBA -> 41301 behaviour-analyst. These do not create collection-level occupation links.
 *
 * Deliberately NOT mapped as collection links (several plausible NOC unit groups, so a single link would mislead):
 *   "behaviour"  Behaviour intervention & autism support: spans social and community service workers
 *                (42201), counsellors, therapists and support workers.
 *   "cannabis"   Cannabis: retail, cultivation, production and head-office roles.
 *   "project"    Project management: the NOC has no single project-manager unit group; it depends on the industry.
 *   "campaign"   Campaign management: marketing, advertising and communications groups.
 *   Generic boards (Zapply, Intern Radar, ...) list every kind of role.
 *
 * To add one, confirm the NOC code and exact title in occupations.json and keep this list and
 * docs/DATA_CONTRACT.md in step.
 */
export interface CuratedOccupation {
  noc: string;
  /** Official NOC 2021 title. */
  title: string;
}

const ECE: CuratedOccupation = { noc: '42202', title: 'Early childhood educators and assistants' };

/** Jobs-page "Field of work" id -> occupation. */
export const FIELD_OCCUPATION: Record<string, CuratedOccupation> = { ece: ECE };

/** Jobs-page source (collection) id -> occupation, for sources whose every posting is one occupation. */
export const COLLECTION_OCCUPATION: Record<string, CuratedOccupation> = {
  'brightpath-careers': ECE,
  'ecebc-careers': ECE,
};

/** The curated occupation for the active Jobs-page filters, if exactly one is implied. */
export function occupationForJobFilters(filters: { field?: string | null; collection?: string | null }): CuratedOccupation | null {
  const byField = filters.field ? FIELD_OCCUPATION[filters.field] : undefined;
  const byCollection = filters.collection ? COLLECTION_OCCUPATION[filters.collection] : undefined;
  if (byField && byCollection && byField.noc !== byCollection.noc) return null;
  return byField ?? byCollection ?? null;
}

/** Jobs-page field id that maps to this NOC, if any (used for the profile's "Openings" link). */
export function fieldForNoc(noc: string): string | null {
  return Object.entries(FIELD_OCCUPATION).find(([, o]) => o.noc === noc)?.[0] ?? null;
}

/** Link text for the occupation profile (one place so later stages can widen it). */
export const PROFILE_LINK_TEXT = 'Outlook, pay and requirements for this occupation';

export const occupationProfilePath = (noc: string, placeId?: string | null) =>
  `/jobs/occupation/${noc}${placeId ? `?place=${encodeURIComponent(placeId)}` : ''}`;
