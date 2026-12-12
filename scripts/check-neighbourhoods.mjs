// Run with node scripts/check-neighbourhoods.mjs.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({
  entryPoints: ['src/components/neighbourhoods/coverage.ts'], write: false, format: 'esm', platform: 'node',
});
const { censusFlagged, comparisonAreas, directoryRows, format, hasProfile, mapLabel, mapLayers } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

const fixture = {
  definitions: { parks: {}, libraries: {}, tenantShelter: {} },
  neighbourhoods: [
    { name: 'Vieux-Québec', metrics: { parks: { value: 0 }, tenantShelter: { value: null } } },
    { name: 'Cap-Blanc', metrics: { libraries: { value: 0 } } },
  ],
};
assert.deepEqual(mapLayers(fixture), ['parks', 'libraries'], 'retain zero counts and omit missing-only layers');
assert.deepEqual(directoryRows(fixture, '').map(n => n.name), ['Cap-Blanc', 'Vieux-Québec']);
assert.deepEqual(directoryRows(fixture, 'vieux quebec'), [fixture.neighbourhoods[0]], 'preserve source order and ignore accents');
assert.equal(censusFlagged({ quality: { dataQualityFlag: '00000' } }), false);
assert.equal(censusFlagged({ quality: { dataQualityFlag: '00010' } }), true);
assert.equal(censusFlagged({ quality: { short_form_data_quality_flag: '1' } }), true);

const first = { id: '01', metrics: { parks: { value: 0 } } };
const second = { id: '02', metrics: { population: { value: 100 } } };
const city = { neighbourhoods: [first, second, { id: '03', metrics: {} }] };
const compare = query => comparisonAreas(city, new URLSearchParams(query));
assert.deepEqual(compare('areaA=02&areaB=01'), [second, first]);
assert.deepEqual(compare('areaA=01&areaB=01'), [first, undefined], 'ignore duplicate selection');
assert.deepEqual(compare('areaA=unknown&areaB=02'), [undefined, second], 'retain valid area in its column');
assert.deepEqual(compare('areaB=03'), [undefined, undefined], 'exclude boundary-only areas');
assert.equal(format(0, { unit: 'percent' }), '0%');
assert.equal(format(null, { unit: 'count' }), 'Not available');
assert.equal(format(undefined, { unit: 'persons' }), 'Not available');
assert.equal(format(1200, { unit: 'CAD_month' }), '$1,200/mo');

let layers = 0;
const path = 'public/data/neighbourhoods/';
for (const file of readdirSync(path).filter(name => name.endsWith('.json'))) {
  const bundle = JSON.parse(readFileSync(path + file, 'utf8'));
  const [a, b] = directoryRows(bundle, '').filter(hasProfile);
  assert.ok(a && b, file + ' needs at least two profiles');
  assert.deepEqual(comparisonAreas(bundle, new URLSearchParams({ areaA: b.id, areaB: a.id })), [b, a], file);
  assert.ok(bundle.boundaryVintage && bundle.definitions.population.period, file + ' comparison dates');
  const keys = mapLayers(bundle);
  assert.equal(new Set(keys).size, keys.length);
  for (const [key, definition] of Object.entries(bundle.definitions)) {
    const available = bundle.neighbourhoods.some(n => Number.isFinite(n.metrics[key]?.value));
    assert.equal(keys.includes(key), available, file + ' / ' + key);
    const label = mapLabel(bundle, key);
    assert.ok(label.includes(definition.period));
    if (key === 'tenantShelter') assert.match(label, /existing tenants/);
  }
  layers += keys.length;
}
assert.ok(layers > 0);
console.log('Neighbourhood directory order, flags and ' + layers + ' published city layers verified.');
