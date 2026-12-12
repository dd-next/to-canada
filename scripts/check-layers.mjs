// Exercise actual selectors and geography cohorts against the shipped snapshot.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const code = buildSync({
  entryPoints: ['src/lib/layers.ts'], bundle: true, format: 'esm', platform: 'node',
  define: { 'import.meta.env': '{}' }, write: false,
}).outputFiles[0].text;
const { buildLayerCatalog, buildMetricLayer, resolveLayer, mapValue } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const read = name => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'));
const places = read('places');
const metrics = read('metrics');
const byPlace = new Map(places.map(p => [p.id, new Map()]));
for (const o of read('observations')) byPlace.get(o.placeId).set(o.metricId, o);
const catalog = buildLayerCatalog(metrics);
const layers = new Map();
for (const metric of metrics.filter(m => m.mapLayer)) {
  const layer = buildMetricLayer(metric, places, byPlace);
  layers.set(metric.id, layer);
  assert.equal(resolveLayer(catalog, metric.id, null).metric.id, metric.id);
  const available = [...layer.data.values()].filter(d => d.shown != null);
  if (available.length) assert.ok(available.some(d => mapValue(d) != null), metric.id + ' is entirely blank');
  if (['province', 'station'].includes(metric.geoLevel)) {
    for (const d of available) assert.ok(d.qualifier && d.value != null, metric.id + ': ' + d.placeId);
  }
}
assert.equal(resolveLayer(catalog, null, null).metric.id, 'rent_asking_1br');
assert.equal(resolveLayer(catalog, 'rent_asking', 'room').metric.id, 'rent_asking_room');
assert.equal(layers.get('lfs_unemployment_rate').data.get('whitehorse').value, null);
assert.ok(layers.get('lfs_unemployment_rate_change_1y').data.get('st-johns').value != null);
for (const m of ['clim_jan_mean_temp', 'imm_retention_5y']) {
  const city = places.find(p => p.id === 'toronto');
  const other = { ...byPlace.get(city.id).get(m), geo: { level: layers.get(m).metric.geoLevel, id: 'wrong' } };
  const invalid = buildMetricLayer(layers.get(m).metric, [city], new Map([[city.id, new Map([[m, other]])]]));
  assert.equal(invalid.counts.ranked, 0);
}
console.log(layers.size + ' map metrics checked for routing, coverage and comparable geographies');

await import('./check-affordability.mjs');
await import('./check-safety.mjs');
