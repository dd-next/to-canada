import { RENT_SHARE_KEY, type LayerDatum } from '../../lib/layers';
import type { Place } from '../../types/contract';
import type { CmaProps } from './geo';

/** The 2021 TopoJSON carries the parent CMA code on both provincial parts. */
export function matchesCensusBoundary(shape: CmaProps, place: Place | undefined, datum: LayerDatum | undefined): boolean {
  const obs = datum?.obs;
  if (!place || !obs || shape.placeId !== place.id || obs.placeId !== place.id || datum.placeId !== place.id) return false;
  // This calculation copies the rent geography but also uses a regional wage.
  if (obs.metricId === RENT_SHARE_KEY) return false;
  if (!shape.cmaId || shape.cmaId !== place.geo.cma?.id || shape.level !== obs.geo.level) return false;
  const level = obs.geo.level;
  if (level !== 'cma' && level !== 'ca' && level !== 'cma_part') return false;
  const expected = level === 'cma_part' ? place.geo.cmaPart : place.geo.cma;
  const id = level === 'cma_part' ? place.geo.province.id + shape.cmaId : shape.cmaId;
  return expected?.level === level && expected.id === id && obs.geo.id === id
    && expected.vintage === '2021' && obs.geo.vintage === expected.vintage
    && !!expected.dguid && obs.geo.dguid === expected.dguid;
}

/** Keep the measured area's name next to the value even when the profile covers another geography. */
export function mapAreaLabel(place: Place, datum: LayerDatum | undefined) {
  const geo = datum?.obs?.geo;
  if (!geo) return place.geo.province.name;
  if (geo.level === 'csd') return 'Municipality · CSD ' + geo.id;
  const local = place.geo.cmaPart ?? place.geo.cma;
  if (local && geo.level === local.level && geo.id === local.id) {
    return [place.statLabel, datum?.qualifier].filter(Boolean).join(' · ');
  }
  return datum?.qualifier || geo.name;
}
