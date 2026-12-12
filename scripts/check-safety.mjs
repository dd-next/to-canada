// Exercise the same 143-place explorer index, map layers and comparison measures as the UI.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const code = buildSync({
  stdin: { contents: `
    export { index } from './src/data/core';
    export { withMunicipalities } from './src/data/explorer';
    export { buildMetricLayer, mapValue } from './src/lib/layers';
    export { buildMeasures, bestWorst } from './src/components/compare/measures';
    export * from './src/data/safety';
  `, resolveDir: process.cwd() },
  bundle: true, format: 'esm', platform: 'node', define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' }, write: false,
}).outputFiles[0].text;
const s = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const read = name => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'));
const sources = [...read('sources'), ...s.safetySources];
assert.equal(sources.length, new Set(sources.map(row => row.id)).size);
const core = s.withMunicipalities(s.index(read('manifest'), read('places'), read('metrics'), read('observations'), sources));
const place = id => core.placeById.get(id);
const measures = s.buildMeasures(core, '1 bedroom', null).filter(m => m.category === 'safety');
assert.equal(measures.length, 8);
for (const m of measures) {
  const layer = s.buildMetricLayer(core.metricById.get(m.id), core.places, core.obsIndex);
  const metro = m.id.endsWith('_metro');
  assert.equal(layer.counts.ok, metro ? 36 : 143);
  assert.equal(layer.counts.ranked, 0);
  assert.equal(m.higherIs, 'neutral');
  assert.equal(s.bestWorst(m.higherIs, [m.data.get('toronto'), m.data.get('vancouver')]).best.size, 0);
  for (const d of layer.data.values()) {
    if (!d.obs) continue;
    assert.equal(d.obs.geo.level, metro ? 'policing_cma' : 'province');
    assert.ok(d.qualifier);
    assert.equal(d.period, String(s.safetyYear));
    assert.equal(d.obs.sourceId, 'statcan-35-10-0026-01');
    assert.equal(d.shown, m.data.get(d.placeId).shown);
  }
}
const metric = core.metricById.get('csi_metro');
const layer = s.buildMetricLayer(metric, core.places, core.obsIndex);
for (const id of ['kingston', 'saint-john']) {
  assert.ok(layer.data.get(id).shown != null);
  assert.equal(s.mapValue(layer.data.get(id)), null);
  assert.equal(s.finderSafety(place(id)), null);
}
for (const id of ['banff', 'iqaluit', 'charlottetown']) {
  assert.equal(layer.data.get(id).shown, null);
  assert.equal(s.finderSafety(place(id)), null);
}
assert.deepEqual(s.finderSafety(place('ottawa')), s.finderSafety(place('gatineau')));
assert.notEqual(s.safetyRegions(place('ottawa')).part.dguid, s.safetyRegions(place('gatineau')).part.dguid);
assert.equal(s.finderSafety(place('nanaimo')).area, 'Nanaimo policing CMA');
assert.equal(s.finderSafety(place('toronto')).overall, layer.data.get('toronto').shown);
assert.equal(s.finderSafety(place('toronto')).canada, s.national.points.at(-1)[0]);
const wrong = { ...layer.data.get('toronto').obs, geo: layer.data.get('vancouver').obs.geo };
const invalid = s.buildMetricLayer(metric, [place('toronto')], new Map([['toronto', new Map([[metric.id, wrong]])]]));
assert.equal(invalid.counts.ok, 0);
console.log('Crime severity: 8 layers, Compare and Finder geography exclusions checked.');
