import type { JobPosting } from './contract';

export type DirectoryPosting = Pick<JobPosting, 'id' | 'title' | 'location' | 'url' | 'postedDate' | 'retrievedAt'> & {
  employer: string;
  placeIds: string[];
  workplace: string | null;
  collections: string[];
};

export interface JobsSnapshot {
  schemaVersion: 1;
  checkedAt: string;
  sources: Record<string, { name: string; url: string; available: boolean; lastReadAt: string | null; supportedCandidates: number | null }>;
  failedBoards: string[];
  postings: DirectoryPosting[];
}
