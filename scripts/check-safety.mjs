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
    export * from './src/components/map/boundaries';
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

// Regional zoom is a second rendering path. A marker can be coloured even when
// the measurement does not describe the Census polygon below that marker.
const shapes = read('geo/canada.topo').objects.cmas.geometries.map(f => f.properties);
const shapeFor = id => shapes.find(f => f.placeId === id);
const datumFor = (id, key) => s.buildMetricLayer(core.metricById.get(key), core.places, core.obsIndex).data.get(id);
for (const m of measures) {
  for (const shape of shapes) {
    const p = place(shape.placeId);
    assert.equal(s.matchesCensusBoundary(shape, p, m.data.get(p.id)), false, m.id + ' ' + p.id);
  }
}
for (const id of ['toronto', 'ottawa', 'gatineau', 'charlottetown']) {
  const shape = shapeFor(id);
  const p = place(id);
  const current = datumFor(id, 'pop_2021');
  assert.equal(s.matchesCensusBoundary(shape, p, current), true, id);
  assert.equal(s.matchesCensusBoundary({ ...shape, cmaId: 'wrong' }, p, current), false);
  const mixed = { ...current, obs: { ...current.obs, metricId: 'rent_share' } };
  assert.equal(s.matchesCensusBoundary(shape, p, mixed), false);
  for (const change of [{ id: 'other' }, { vintage: '2011' }, { dguid: 'other' }]) {
    const stale = { ...current, obs: { ...current.obs, geo: { ...current.obs.geo, ...change } } };
    assert.equal(s.matchesCensusBoundary(shape, p, stale), false);
  }
}
for (const key of ['clim_jan_mean_temp', 'municipal_population', 'imm_retention_5y', 'jvws_vacancy_rate']) {
  assert.equal(s.matchesCensusBoundary(shapeFor('toronto'), place('toronto'), datumFor('toronto', key)), false);
}
const toronto = place('toronto');
assert.equal(s.matchesCensusBoundary(shapeFor('toronto'), toronto, datumFor('toronto', 'rent_asking_1br')), true);
assert.equal(s.mapAreaLabel(toronto, datumFor('toronto', 'rent_asking_1br')), 'Toronto CMA');
assert.equal(s.mapAreaLabel(toronto, layer.data.get('toronto')), 'Toronto policing CMA');
assert.equal(s.mapAreaLabel(toronto, datumFor('toronto', 'csi_province')), 'Province-wide value (Ontario)');
console.log('Census polygon eligibility and marker area labels checked.');
