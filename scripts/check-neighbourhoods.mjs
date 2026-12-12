// Run with node scripts/check-neighbourhoods.mjs.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({
  entryPoints: ['src/components/neighbourhoods/coverage.ts'], write: false, format: 'esm', platform: 'node',
});
const { censusFlagged, directoryRows, mapLabel, mapLayers } =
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

let layers = 0;
const path = 'public/data/neighbourhoods/';
for (const file of readdirSync(path).filter(name => name.endsWith('.json'))) {
  const bundle = JSON.parse(readFileSync(path + file, 'utf8'));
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
