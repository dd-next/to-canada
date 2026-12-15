// Run with node scripts/check-neighbourhoods.mjs.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({
  entryPoints: ['src/components/neighbourhoods/coverage.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
});
const { censusFlagged, comparisonAreas, coverageSummary, directoryRows, format, formatDates, hasProfile, mapLabel, mapLayers, mapScale } =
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
const tracts = { neighbourhoods: [
  { name: 'Tract A', metrics: { carFree: { value: 0 } }, quality: { postalPrefixes: 'H1W H1X H1Y' } },
  { name: 'Tract B', metrics: { carFree: { value: null } } },
  { name: 'Tract C', metrics: { carFree: { value: 72 } } },
] };
assert.deepEqual(directoryRows(tracts, 'h1y'), [tracts.neighbourhoods[0]], 'search beyond displayed prefixes');
for (const [order, names] of [['low', ['A', 'C', 'B']], ['high', ['C', 'A', 'B']]]) {
  assert.deepEqual(directoryRows(tracts, '', 'carFree', order).map(n => n.name.at(-1)), names, 'retain zero and put missing last');
}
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
assert.equal(formatDates('2016'), '2016');
assert.equal(formatDates('2026-12-07'), 'Dec 7, 2026');
assert.equal(formatDates('Feed 2026-12-10 to 2027-01-03'), 'Feed Dec 10, 2026 to Jan 3, 2027');

const percentScale = (...values) => mapScale({
  definitions: { share: { unit: 'percent' } },
  neighbourhoods: values.map(value => ({ metrics: { share: { value } } })),
}, 'share');
assert.equal(percentScale(null, undefined), null);
const flat = percentScale(null, 7, 7);
assert.deepEqual([flat.min, flat.max], [7, 7]);
assert.doesNotMatch(flat.fill(7), /NaN|Infinity/);
assert.equal(percentScale(0, 12, null).min, 0);
const narrow = percentScale(2, null, 15);
const full = percentScale(0, 100);
assert.equal(narrow.fill(2), full.fill(0));
assert.equal(narrow.fill(15), full.fill(100));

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
  const preferred = ['carFree', 'tenantShelter', 'renters', 'livingAlone'].find(key => keys.includes(key));
  if (preferred) assert.equal(keys[0], preferred, file + ' default layer');
  if (bundle.placeId === 'vancouver') {
    const summary = coverageSummary(bundle);
    assert.equal(summary.match(/local planning areas/g)?.length, 1);
    assert.match(summary, /Musqueam 2 reserve/);
    assert.match(summary, /Stanley Park/);
    assert.doesNotMatch(summary, /CSD|CMA|polygons/);
  }
  for (const [key, definition] of Object.entries(bundle.definitions)) {
    const values = bundle.neighbourhoods.map(n => n.metrics[key]?.value).filter(Number.isFinite);
    assert.equal(keys.includes(key), values.length > 0, file + ' / ' + key);
    const label = mapLabel(bundle, key);
    const qualifier = key === 'tenantShelter' ? ' (existing tenants)' : '';
    assert.equal(label, definition.label + qualifier + ' · ' + formatDates(definition.period));
    assert.doesNotMatch(label, /\d{4}-\d{2}-\d{2}/);
    if (!values.length) continue;
    const scale = mapScale(bundle, key);
    assert.equal(scale.min, definition.unit === 'percent' ? Math.min(...values) : 0, label);
    assert.equal(scale.max, Math.max(...values), label);
    if (scale.min !== scale.max) assert.notEqual(scale.fill(scale.min), scale.fill(scale.max), label);
  }
  layers += keys.length;
}
assert.ok(layers > 0);
console.log('Neighbourhood directory, coverage, defaults, labels and scales verified across ' + layers + ' published city layers.');
