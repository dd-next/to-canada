// Keep the directory small. A reader downloads just the description they open.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const data = 'dist/data';
const snapshot = JSON.parse(await readFile(join(data, 'jobs.json'), 'utf8'));
const directory = 'job-descriptions';
await mkdir(join(data, directory), { recursive: true });

const hash = (value) => createHash('sha256').update(value).digest('hex');
for (const job of snapshot.postings) {
  if (!job.description) continue;
  const file = hash(job.id) + '.json';
  const body = JSON.stringify({ id: job.id, description: job.description });
  // A job keeps its path across deployments; amended descriptions get a fresh cache key.
  job.descriptionFile = directory + '/' + file + '?v=' + hash(body).slice(0, 16);
  await writeFile(join(data, directory, file), body);
  delete job.description;
}
await writeFile(join(data, 'jobs-index.json'), JSON.stringify(snapshot) + '\n');
