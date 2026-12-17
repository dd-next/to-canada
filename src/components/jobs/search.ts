import municipalities from '../../data/municipalities.json';
import { normalize, provinceName } from '../../lib/places';
import type { DirectoryPosting } from '../../types/jobs';

/** Dev serves the full snapshot; production serves the compact index (descriptions are separate files). */
export const JOBS_INDEX = import.meta.env.DEV ? 'jobs.json' : 'jobs-index.json';

export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/behaviour/g, 'behavior');

export function searchText(job: DirectoryPosting) {
  const words = [job.title, job.employer, job.location, ...(job.fields ?? [])];
  if (job.fields?.includes('ece') && /\bassistan(?:t|te)s?\b|\bece[ -]?a\b|\beca\b|\baide[- ]educat/.test(fold(job.title))) {
    words.push('assistant ECA ECEA');
  }
  if (job.fields?.includes('behaviour')) words.push('autism support');
  return fold(words.join(' '));
}

/** Occupation links match a phrase in the title only. Keep the general
 * directory search broad enough to find partial employer and place names. */
const titleWords = (text: string) => fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function jobSearch(query: string, titleOnly: boolean) {
  if (titleOnly) {
    const phrase = titleWords(query);
    return (job: DirectoryPosting) => !phrase || (` ${titleWords(job.title)} `).includes(` ${phrase} `);
  }
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  return (job: DirectoryPosting) => {
    const text = searchText(job);
    return words.every((word) => text.includes(word));
  };
}

// Require the exact municipality and province in the same location segment.
// A similar name, a remote listing or a province alone cannot establish a match.
const addresses = new Map(municipalities.map(({ id, name, province }) => [
  id, new Set([province, provinceName(province)].map(pr => normalize(name + ' ' + pr))),
]));

// Mirror the pipeline retention window even if every scheduled refresh fails.
export function listingDeadline(job: DirectoryPosting) {
  const retention = Date.parse(job.retrievedAt) + 7 * 86_400_000;
  return job.validThrough ? Math.min(retention, Date.parse(job.validThrough)) : retention;
}

export function isListed(job: DirectoryPosting, now: number, area?: string | null) {
  if (!(listingDeadline(job) > now)) return false;
  const local = area && addresses.get(area);
  if (local) {
    return job.location.split(' · ').some(label => local.has(normalize(label).replace(/ canada$/, '')));
  }
  return !area || job.placeIds.includes(area);
}

/** Count only matching postings. Filtering or expiry can leave one live requisition in a group. */
export function possibleRepeats(results: DirectoryPosting[]) {
  const counts = new Map<string, number>();
  for (const job of results) {
    if (job.repeatGroup) counts.set(job.repeatGroup, (counts.get(job.repeatGroup) ?? 0) + 1);
  }
  const total = [...counts.values()].reduce((sum, count) => sum + count - 1, 0);
  const includes = (job: DirectoryPosting) => !!job.repeatGroup && (counts.get(job.repeatGroup) ?? 0) > 1;
  return { total, includes };
}
