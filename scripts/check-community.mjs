// Verify the shared runtime catalogue, including sources outside the core statistical snapshot.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const code = buildSync({
  stdin: { contents: `
    export { supplementSources } from './src/data/supplementSources';
    export { supplementalChecks } from './src/components/sources/SupplementChecks';
    export { withMunicipalities } from './src/data/explorer';
    export { index } from './src/data/core';
    export { geography } from './src/components/sources/checks';
  `, resolveDir: process.cwd() },
  bundle: true, format: 'esm', platform: 'node', write: false, define: { 'import.meta.env': '{}' },
}).outputFiles[0].text;
const { supplementSources, supplementalChecks, withMunicipalities, index, geography } =
  await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

const read = name => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'));
const sources = [...read('sources'), ...supplementSources];
const checks = [...read('freshness-checks'), ...supplementalChecks()];
const app = withMunicipalities(index(read('manifest'), read('places'), read('metrics'), read('observations'), sources),
  read('study/municipal'), read('vacancy-regions'));
assert.equal(app.sourceById.size, sources.length, 'Duplicate source ID');
assert.equal(app.metricById.size, app.metrics.length, 'Duplicate metric ID');
assert.equal(app.placeById.size, 143);
assert.equal(checks.length, sources.length);
assert.deepEqual(new Set(checks.map(r => r.sourceId)), new Set(app.sourceById.keys()));
const vacancyTable = read('vacancies');
const regions = read('vacancy-regions');
assert.equal(regions.period, vacancyTable.latest);
assert.equal(Object.keys(regions.regions).length, 55);
for (const [dguid, values] of Object.entries(regions.regions)) {
  const key = dguid.slice(-4);
  assert.equal(dguid, '2021S0500' + key);
  for (const [field, pair] of Object.entries(values)) {
    const region = vacancyTable.region[key];
    assert.deepEqual(pair, [region[field].at(-1), region[field + 'Q'].at(-1)]);
  }
}
const rates = app.byMetric.get('jvws_vacancy_rate');
assert.equal(rates.length, 120);
assert.ok(rates.every(row => row.flags.includes('regional_value') &&
  row.geo.dguid === app.placeById.get(row.placeId).geo.economicRegions[0].dguid));
assert.equal(app.obsIndex.get('banff').get('jvws_vacancy_rate'), undefined);
if (regions.period === '2026-Q2') {
  assert.equal(app.obsIndex.get('red-deer').get('jvws_vacancy_rate').value, 3.6);
  assert.equal(app.obsIndex.get('red-deer').get('jvws_job_vacancies').value, 3180);
}
const levels = new Map();
const keys = new Set();
for (const row of app.observations) {
  assert.ok(app.placeById.has(row.placeId), row.placeId);
  assert.ok(app.metricById.has(row.metricId), row.metricId);
  assert.ok(app.sourceById.has(row.sourceId), row.sourceId);
  assert.ok(row.value === null || Number.isFinite(row.value), row.metricId);
  const key = [row.placeId, row.metricId, row.period].join('/');
  assert.ok(!keys.has(key), key);
  keys.add(key);
  if (!levels.has(row.sourceId)) levels.set(row.sourceId, new Set());
  levels.get(row.sourceId).add(row.geo.level);
}
for (const source of sources) {
  const label = source.geographyLabel || geography(source.id, levels.get(source.id));
  assert.ok(label && !label.includes('undefined'), source.id);
}
for (const row of checks) {
  if (row.lastSuccessfulCheckAt && row.checkedAt) {
    assert.ok(Date.parse(row.lastSuccessfulCheckAt) <= Date.parse(row.checkedAt), row.sourceId);
  }
}
const citations = read('manual-checks');
for (const [key, citation] of Object.entries(citations)) {
  if (app.sourceById.has(key) && app.sourceById.get(key).url === citation.url) {
    assert.ok(!citation.lastGood || Date.parse(citation.lastGood.checkedAt) <= Date.parse(citation.checkedAt), key);
  }
}
console.log('Combined catalogue checked', {
  places: app.places.length, metrics: app.metrics.length, observations: app.observations.length,
  numeric: app.observations.filter(o => o.value !== null).length, sources: sources.length, citations: Object.keys(citations).length,
});
