/** Ordinary navigation carries only reproducible public controls. */
export function withNavigationContext(to: string, current: URLSearchParams): string {
  const [path, query = ''] = to.split('?');
  if (!['/', '/compare', '/budget', '/find-my-city'].includes(path) && !path.startsWith('/place/')) return to;
  const next = new URLSearchParams(query);
  const basis = current.get('rentBasis');
  if (['/compare', '/budget', '/find-my-city'].includes(path) && !next.has('rentBasis') && (basis === 'asking' || basis === 'cmhc'))
    next.set('rentBasis', basis);
  for (const key of ['noc', 'unit']) if (!next.has(key) && current.has(key)) next.set(key, current.get(key)!);
  if (path === '/compare' && !next.has('compare') && current.has('compare')) next.set('compare', current.get('compare')!);
  if (path === '/budget' && !next.has('place') && current.has('place')) next.set('place', current.get('place')!);
  if (['/compare', '/budget'].includes(path) && !next.has('student') && current.get('student') === '1') next.set('student', '1');
  const suffix = next.toString();
  return path + (suffix ? `?${suffix}` : '');
}
