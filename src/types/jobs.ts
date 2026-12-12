import type { JobPosting } from './contract';

export type DirectoryPosting = Pick<JobPosting, 'id' | 'title' | 'location' | 'url' | 'postedDate' | 'retrievedAt'> & {
  employer: string;
  placeIds: string[];
  workplace: string | null;
  collections: string[];
  fields?: string[];
  validThrough?: string;
  repeatGroup?: string;
  payCAD?: { min: number; max: number; period: 'hour' | 'day' | 'week' | 'month' | 'year'; tier: string | null }[];
  international?: { quote: string; url: string };
  description?: string;
  descriptionFile?: string;
};

export interface JobsSnapshot {
  schemaVersion: 1;
  checkedAt: string;
  fields?: Record<string, string>;
  internationalSearch?: boolean;
  sources: Record<string, { name: string; url: string; available: boolean; lastReadAt: string | null; supportedCandidates: number | null; field?: string | null }>;
  failedBoards: string[];
  postings: DirectoryPosting[];
}
