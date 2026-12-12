// Verify actual profile selectors, Finder exclusions and regional layers in one bundled module.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const code = buildSync({
  stdin: {
    contents: "export * from './src/data/regionalCare'; export * from './src/data/explorer'; export { index } from './src/data/core'; export * from './src/lib/layers';",
    resolveDir: process.cwd(),
  }, bundle: true, format: 'esm', platform: 'node', write: false, define: { 'import.meta.env': '{}' },
}).outputFiles[0].text;
const { buildMetricLayer, regionalCare, healthContext, healthMetrics, withMunicipalities, index } =
  await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const read = name => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'));
const app = withMunicipalities(index(read('manifest'), read('places'), read('metrics'), read('observations'), read('sources')));
const get = slug => app.placeById.get(slug);
assert.equal(regionalCare(get('toronto')).provider, 84.4);
assert.equal(regionalCare(get('calgary')).id, '4832');
assert.equal(regionalCare(get('halifax')), null);
assert.equal(regionalCare(get('whitehorse')), null);
assert.equal(regionalCare(get('charlottetown')), null);
assert.equal(regionalCare(get('kuujjuaq')).provider, null);
assert.equal(healthContext(get('vancouver')).supply.id, '5932');
assert.equal(healthContext(get('gatineau')).regular.value, 82.6);
assert.equal(app.places.filter(p => regionalCare(p)?.provider != null).length, 123);
for (const [index, metric] of healthMetrics.entries()) {
  const layer = buildMetricLayer(metric, app.places, app.obsIndex);
  assert.equal(layer.counts.ranked, 0);
  assert.equal(layer.primaryPeriod, index === 3 ? '2025/2026' : '2025');
  if (index < 3) assert.equal(layer.counts.ok, [123, 122, 98][index]);
  for (const row of layer.data.values()) {
    assert.equal(row.rank, undefined);
    if (row.value != null) assert.equal(row.obs.geo.level, 'health_region');
  }
}
console.log('Regional health selectors and geography checks passed');
