import type { Place, ProgramRecord } from '../../types/contract';

/** Keep the historical check date. The announced end of the pilot does not establish local intake. */
export function applyPilotClosure(p: ProgramRecord, today = new Date().toISOString().slice(0, 10)): ProgramRecord {
  if (p.id !== 'rcip' || p.status?.value !== 'open' || today < '2027-01-01' || p.lastChecked >= '2027-01-01') return p;
  return { ...p, status: { ...p.status, value: 'closed' } };
}

/** Editorial navigation over the publisher-derived program categories. */
export const PROGRAM_GROUPS = [
  { id: '', label: 'All', categories: [] },
  { id: 'federal', label: 'Federal', categories: ['federal_economic'] },
  { id: 'provincial', label: 'Provincial & territorial', categories: ['provincial_nominee'] },
  { id: 'quebec', label: 'Quebec', categories: ['quebec'] },
  { id: 'community', label: 'Community pilots', categories: ['community_pilot'] },
  { id: 'atlantic', label: 'Atlantic', categories: ['atlantic'] },
  { id: 'support', label: 'Newcomer support', categories: ['pre_arrival', 'settlement_support'] },
] as const;

export function programInGroup(program: Pick<ProgramRecord, 'category'>, group: string): boolean {
  const selected = PROGRAM_GROUPS.find((item) => item.id === group);
  return !selected || selected.id === '' || (selected.categories as readonly string[]).includes(program.category);
}

/**
 * Jurisdiction identifies the operator, not necessarily the destination.
 * programTags comes from the verified pilot mappings and Atlantic provinces
 * in build_app_data.py. Unmapped communities remain in the full directory.
 */
export function programMatchesPlace(program: ProgramRecord, place: Place): boolean {
  if (program.placeIds?.length) return program.placeIds.includes(place.id);
  // IRCC lists the same 14 communities for the permanent route. This match is geographic only.
  if (program.id === 'rural-program') return !!place.programTags?.includes('rcip');
  if (program.category === 'community_pilot' || program.category === 'atlantic') {
    return !program.parentId && !!place.programTags?.includes(program.id);
  }
  // Designated rural communities only. Neither Calgary nor Edmonton is a
  // confirmed match. A future explicit city mapping takes precedence above.
  if (program.id === 'ab-aaip-rural-renewal') return false;
  if (program.jurisdiction !== 'federal') return program.jurisdiction === place.province;
  if (program.id === 'pnp-overview') return place.province !== 'QC' && place.province !== 'NU';
  if (place.province === 'QC') {
    // Quebec selects its own economic immigrants. IRCC's provider finder
    // excludes Quebec but its pre-arrival and settling guides are national.
    return program.category !== 'federal_economic' && program.id !== 'ircc-newcomer-services';
  }
  return true;
}

export function programGroupHref(search: string, group: string, hash = ''): string {
  const params = new URLSearchParams(search);
  if (group) params.set('group', group); else params.delete('group');
  // A selected detail is an entry point, not a hidden constraint on the next group.
  params.delete('program');
  const query = params.toString();
  return `/immigration/programs${query ? `?${query}` : ''}${hash}`;
}
