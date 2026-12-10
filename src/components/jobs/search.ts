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

/** Postings still listed at `now` whose text contains every word of the query (same rule as the Jobs page search box). */
export function countMatches(postings: DirectoryPosting[], query: string, now: number, area?: string | null): number {
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  return postings.filter((job) => {
    if (job.validThrough && Date.parse(job.validThrough) <= now) return false;
    if (area && !job.placeIds.includes(area)) return false;
    const text = searchText(job);
    return words.every((word) => text.includes(word));
  }).length;
}
