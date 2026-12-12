// Real map and comparison wiring, plus historical illustrations and gaps.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const built = buildSync({
  stdin: { contents: `
    export * from './src/data/affordability';
    export { withMunicipalities } from './src/data/explorer';
    export { index } from './src/data/core';
    export { buildMetricLayer, buildLayerCatalog, resolveLayer } from './src/lib/layers';
    export { mapAreaLabel } from './src/components/map/boundaries';
    export { buildMeasures } from './src/components/compare/measures';
    export { incomeInsight } from './src/components/insights/affordability';
  `, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', define: { 'import.meta.env': '{}' }, write: false,
});
const { affordabilitySources, affordabilityMetrics, afterHousing, affordabilityFor, renterShare,
  index, withMunicipalities, buildMetricLayer, buildLayerCatalog, resolveLayer, buildMeasures, mapAreaLabel, incomeInsight } =
  await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const read = name => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'));
const sources = [...read('sources'), ...affordabilitySources];
assert.equal(new Set(sources.map(s => s.id)).size, sources.length);
const core = withMunicipalities(index({}, read('places'), read('metrics'), read('observations'), sources));
const catalog = buildLayerCatalog(core.metrics);
const compare = buildMeasures(core, '1 bedroom', null);
const toronto = core.placeById.get('toronto');
for (const metric of affordabilityMetrics) {
  const layer = buildMetricLayer(metric, core.places, core.obsIndex);
  assert.equal(resolveLayer(catalog, metric.id, null).metric.id, metric.id);
  assert.equal(layer.counts.ok, 143);
  assert.equal(layer.primaryPeriod, metric.unit === 'percent' ? '2021' : '2020');
  const datum = layer.data.get('toronto');
  assert.equal(datum.obs.geo.dguid, '2021A00053520005');
  assert.match(mapAreaLabel(toronto, datum), /CSD 3520005/);
  assert.ok(core.sourceById.has(datum.obs.sourceId));
  assert.equal(compare.find(m => m.id === metric.id).data.get('toronto').shown, datum.shown);
  assert.ok(layer.data.get('pond-inlet').flags.includes('use_with_caution'));
}
const row = affordabilityFor(toronto);
assert.equal(row.valueToIncome, 900000 / 84000);
assert.equal(Math.round(afterHousing(row.household[1], row.renterMedian)), 4667);
assert.equal(afterHousing(null, 1200), null);
assert.equal(afterHousing(60000, null), null);
assert.equal(afterHousing(60000, 0), 5000);
assert.equal(affordabilityFor({ ...toronto, geo: { ...toronto.geo, principalCsd: toronto.geo.cma } }), null);
assert.equal(affordabilityFor({ ...toronto, geo: { ...toronto.geo, principalCsd: { ...toronto.geo.principalCsd, dguid: '2021S0503535' } } }), null);
assert.equal(renterShare(row.renters.children).percent.toFixed(1), '24.5');
assert.equal(renterShare([15, null]), null);
assert.equal(renterShare([0, 0]), null);
assert.equal(renterShare([10, 0]).percent, 0);
assert.equal(renterShare(affordabilityFor(core.placeById.get('souris')).renters.couple), null);
const insight = incomeInsight(core.places);
assert.equal(insight.charts[0].series[0].points[0].placeId, 'iqaluit');
assert.equal(insight.charts[1].series[0].points[0].placeId, 'cambridge-bay');
assert.equal(insight.findings[0].stat.value, 9583);
assert.ok(insight.methodology.join(' ').includes('Pond Inlet'));
assert.equal(incomeInsight([]), null);
console.log('Census household data checked across map, comparison, estimates and insights');
