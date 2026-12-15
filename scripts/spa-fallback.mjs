// Post-build: make client-side routes load with HTTP 200 on static hosts.
// - dist/404.html: fallback for any unknown path (still renders the app).
// - dist/<route>.html for every known route (GitHub Pages serves /x from x.html),
//   so shared links such as /place/toronto return 200 instead of the 404 fallback.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const dist = 'dist';
const index = join(dist, 'index.html');
if (existsSync(index)) {
  copyFileSync(index, join(dist, '404.html'));
  const read = (p) => {
    try {
      return JSON.parse(readFileSync(p, 'utf8'));
    } catch {
      return [];
    }
  };
  const routes = ['find-my-city', 'compare', 'budget', 'jobs', 'insights', 'immigration', 'express-entry', 'updates', 'sources', 'about',
    'immigration/programs', 'immigration/express-entry', 'immigration/express-entry/rounds', 'immigration/updates', 'immigration/lmia',
    'services', 'services/updates', 'services/sources', 'study', 'study/schools', 'study/fields', 'study/students', 'study/costs', 'immigration/study'];
  routes.push('study/allocations', 'immigration/allocations', 'insights/international-student-cap');
  routes.push('plan', 'family', 'jobs/careers', 'immigration/explorer');
  for (const p of read('src/data/municipalities.json')) routes.push(`place/${p.id}`);
  for (const p of read('public/data/places.json')) routes.push(`place/${p.id}`);
  // A local map may have a dedicated route within a broader city profile.
  const files = read('public/data/manifest.json').files ?? {};
  for (const file of Object.keys(files)) {
    if (!/^neighbourhoods\/[a-z0-9-]+\.json$/.test(file)) continue;
    const neighbourhoods = read(`public/data/${file}`);
    if (Array.isArray(neighbourhoods.neighbourhoods)) {
      routes.push(`place/${neighbourhoods.placeId}/neighbourhoods`);
      for (const n of neighbourhoods.neighbourhoods) routes.push(`place/${neighbourhoods.placeId}/neighbourhoods/${n.id}`);
    }
  }
  routes.push('insights/income-after-housing');
  for (const i of read('public/data/insights/index.json')) routes.push(`insights/${i.id}`);
  for (const o of read('public/data/occupations.json')) routes.push(`jobs/occupation/${o.noc}`);
  for (const r of routes) {
    const file = join(dist, `${r}.html`);
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(index, file);
  }
  console.log(`spa-fallback: 404.html + ${routes.length} route entry pages`);
}
