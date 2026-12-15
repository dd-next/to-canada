/** Primary navigation (lead-owned). Labels are short, uppercase in the UI. */
export const NAV = [
  { to: '/', label: 'Explore', end: true },
  { to: '/plan', label: 'My plan' },
  { to: '/compare', label: 'Compare' },
  { to: '/budget', label: 'Budget' },
  { to: '/family', label: 'Family' },
  { to: '/jobs', label: 'Jobs' },
  { to: '/study', label: 'Study' },
  { to: '/insights', label: 'Insights' },
  { to: '/immigration', label: 'Immigration' },
  { to: '/services', label: 'Services' },
] as const;

export const IMMIGRATION_NAV = [
  { to: '/immigration/programs', label: 'Programs' },
  { to: '/immigration/explorer', label: 'Explorer' },
  { to: '/immigration/study', label: 'Study & PGWP' },
  { to: '/immigration/allocations', label: 'Permit allocations' },
  { to: '/immigration/express-entry', label: 'EE Calculator' },
  { to: '/immigration/express-entry/rounds', label: 'EE Draw History' },
  { to: '/immigration/updates', label: 'Updates' },
  { to: '/immigration/lmia', label: 'LMIA History' },
] as const;

export const SERVICES_NAV = [
  { to: '/services', label: 'Directory' },
  { to: '/services/updates', label: 'Update log' },
  { to: '/services/sources', label: 'Sources & credits' },
] as const;

export const STUDY_NAV = [
  { to: '/study', label: 'Overview' },
  { to: '/study/schools', label: 'Schools' },
  { to: '/study/fields', label: 'Fields of study' },
  { to: '/study/students', label: 'Students' },
  { to: '/study/allocations', label: 'Permit allocations' },
  { to: '/study/costs', label: 'Costs and earnings' },
] as const;

export const FOOTER_NAV = [
  { to: '/sources', label: 'Sources & methods' },
  { to: '/about', label: 'About' },
] as const;
