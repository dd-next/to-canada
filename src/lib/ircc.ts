import type { IRCCUpdateSource } from '../types/updates';

const STALE_AFTER = 24 * 60 * 60 * 1000;

export function checkedAt(iso: string | null) {
  if (!iso) return 'No successful check recorded';
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return 'Check time unavailable';
  return `${new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(date)} UTC`;
}

export function isStale(source: IRCCUpdateSource) {
  const successful = source.lastSuccessfulCheckAt ? Date.parse(source.lastSuccessfulCheckAt) : NaN;
  return source.status === 'failed' || !Number.isFinite(successful) || Date.now() - successful > STALE_AFTER;
}
