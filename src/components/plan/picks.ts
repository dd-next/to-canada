import { useSyncExternalStore } from 'react';

/** Keep a readable label after a posting expires. Build links from local routes
 * and escaped identifiers, never from an address in browser storage. */
export interface PlanPick {
  kind: 'job' | 'program';
  id: string;
  label: string;
}

export const pickHref = (pick: PlanPick) =>
  (pick.kind === 'job' ? '/jobs?job=' : '/immigration/programs?program=') + encodeURIComponent(pick.id);

export function cleanPicks(value: unknown): PlanPick[] {
  if (!Array.isArray(value)) return [];
  const result = new Map<string, PlanPick>();
  for (const item of value) {
    const kind = item?.kind;
    if ((kind !== 'job' && kind !== 'program') || typeof item.id !== 'string' || !item.id || item.id.length > 200 ||
        typeof item.label !== 'string' || !item.label.trim()) continue;
    result.set(kind + ':' + item.id, { kind, id: item.id, label: item.label.trim().slice(0, 400) });
  }
  return [...result.values()];
}

const key = 'nw:plan-picks:v1';
function read() {
  try {
    return cleanPicks(JSON.parse(window.localStorage.getItem(key) ?? '[]'));
  } catch {
    return [];
  }
}

let current = typeof window === 'undefined' ? [] : read();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit() {
  listeners.forEach(listener => listener());
}

if (typeof window !== 'undefined') window.addEventListener('storage', event => {
  if (event.key !== key && event.key !== null) return;
  current = read();
  emit();
});

export function setPlanPicks(next: PlanPick[]): boolean {
  current = cleanPicks(next);
  try {
    window.localStorage.setItem(key, JSON.stringify(current));
    return true;
  } catch {
    return false;
  } finally {
    emit();
  }
}

const get = () => current;
export function usePlanPicks() {
  return useSyncExternalStore(subscribe, get, get);
}
