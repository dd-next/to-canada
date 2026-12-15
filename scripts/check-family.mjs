// Offline checks for the two StatCan fee series, official CCB worksheet,
// local-only family scenario, comparable rankings, and public school map.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export * from './src/model/family';
      export { familyPrograms } from './src/data/familyPrograms';
      export { DEFAULT_SCENARIO, buildModel, publicBudgetParams } from './src/components/budget/scenario';
      export { PROVINCE_ORDER } from './src/lib/places';
      export { index } from './src/data/core';
      export { withMunicipalities } from './src/data/explorer';
    `,
    resolveDir: process.cwd(), loader: 'ts',
  },
  bundle: true, format: 'esm', platform: 'node', write: false, define: { 'import.meta.env': '{}' },
});
const {
  childBenefit, feeReference, totalCare, familyScenario, initialHousehold, familyPrograms,
  DEFAULT_SCENARIO, buildModel, publicBudgetParams, PROVINCE_ORDER, rankFamilies, index, withMunicipalities,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const read = path => JSON.parse(readFileSync(path + '.json', 'utf8'));
const profile = { ages: [5], afni: 38237, custody: 'full', status: 'eligible', caregiver: true, taxResident: true };
const ccb = changes => childBenefit({ ...profile, ...changes });
assert.equal(ccb({}).monthly, 679.75);
assert.equal(ccb({ ages: [6] }).annual, 6883);
assert.equal(ccb({ afni: 45000 }).annual, 7683.59);
assert.equal(ccb({ afni: 45000, custody: 'shared' }).monthly, 320.15);
assert.equal(ccb({ status: 'temporary', ages: [0, 17], afni: 0 }).annual, 15040);
assert.equal(ccb({ afni: 1000000 }).annual, 0);
assert.equal(ccb({ afni: 235000 }).lumpSum, true);
for (const [i, below] of [3122.70, 6022.35, 8475.90, 10260.30, 10260.30].entries()) {
  const ages = Array(i + 1).fill(3);
  assert.equal(ccb({ ages, afni: 82847 }).reduction, below);
  assert.equal(ccb({ ages, afni: 83847 }).reduction, [3155, 6079, 8556, 10355, 10355][i]);
}
for (const input of [{ status: 'waiting' }, { status: 'unknown' }, { caregiver: false }, { custody: 'mixed' },
  { taxResident: false }, { ages: [18] }, { ages: [-1] }, { ages: [] }, { afni: null }, { afni: -1 }, { afni: NaN }]) {
  assert.equal(ccb(input).monthly, undefined);
}
console.log('ok CCB eligibility gates, age cutoffs, custody and published phase-outs');

const fees = read('src/data/family-care');
assert.deepEqual(Object.keys(fees.rates).sort(), [...PROVINCE_ORDER].sort());
for (const code of PROVINCE_ORDER) {
  const info = familyPrograms[code];
  for (const url of [info.healthUrl, info.benefitUrl, info.subsidyUrl]) assert.equal(new URL(url).protocol, 'https:');
  for (const age of [3, 4]) {
    const rate = feeReference(code, age, 20);
    const row = fees.rates[code][age === 3 ? 'younger' : 'older'];
    assert.equal(rate.amount === null, row.quality === 'F');
    assert.equal(rate.caution, row.quality === 'E');
    if (rate.amount !== null) assert.ok(rate.range[0] <= rate.amount && rate.amount <= rate.range[1]);
  }
  assert.ok(feeReference(code, 12, 20).daily > 0);
}
assert.equal(totalCare('AB', [3, 4, 7], 20), 1542.4);
assert.equal(totalCare('BC', [0, 5], 20), 1078);
assert.equal(totalCare('ON', [6], 20), 500.2);
assert.equal(totalCare('ON', [2, 4], 20), null);
assert.equal(totalCare('NU', [0], 20), null);
assert.equal(totalCare('AB', [13], 20), null);
assert.equal(totalCare('AB', [6], 0), null);
console.log('ok 13 jurisdictions, suppressed fees, age changes and school-day arithmetic');

const load = name => read('public/data/' + name);
const core = withMunicipalities(index({}, load('places'), load('metrics'), load('observations'), load('sources')));
const original = { ...DEFAULT_SCENARIO, household: 3, childCount: 1, income: 5000, savings: 25000,
  user: { childcare: 1279, children: 50, utilities: 75 } };
const draft = familyScenario(original, 'calgary', 2, 1, 326.25, 50);
assert.deepEqual(initialHousehold(draft), { adults: 2, count: 1 });
assert.equal(draft.savings, 25000);
assert.equal(draft.income, 5000);
assert.deepEqual(draft.user, { childcare: 326.25, children: 50, utilities: 75 });
assert.equal(original.user.childcare, 1279);
assert.deepEqual(familyScenario(draft, 'calgary', 2, 1, 0, null).user, { childcare: 0, utilities: 75 });
assert.equal(familyScenario(original, 'calgary', 2, 1, null, 30), null);
assert.equal(familyScenario(original, 'calgary', 2, 5, 100, 0), null);
assert.equal(familyScenario({ ...draft, earners: [{}, {}] }, 'calgary', 1, 1, 100, 0), null);
assert.equal(familyScenario({ ...draft, secondNoc: '42202' }, 'calgary', 1, 1, 100, 0), null);
assert.doesNotMatch(publicBudgetParams(draft).toString(), /326|25000|child|income|ages|5000/);
const calgary = core.placeById.get('calgary');
const after = buildModel(core, calgary, draft);
const before = buildModel(core, calgary, { ...draft, user: { utilities: 75 } });
assert.equal(Math.round(100 * (after.result.monthlySpending - before.result.monthlySpending)), 37625);
assert.equal(after.inputs.takeHomeMonthly, before.inputs.takeHomeMonthly);
const ranked = rankFamilies(core, 'burden', false, 0);
assert.ok(ranked.length > 100 && ranked.every((r, i) => !i || r.value >= ranked[i - 1].value));
const filtered = rankFamilies(core, 'transit', true, 70);
assert.ok(filtered.length > 0 && filtered.every((r, i) => r.provider.provider >= 70 && r.safety.overall <= r.safety.canada
  && (!i || r.value <= filtered[i - 1].value)));
assert.equal(rankFamilies(core, 'care', false, 101).length, 0);
console.log('ok budget consistency, privacy, earner protection and family city criteria');

const schools = read('src/data/family-schools');
const districts = new Set(schools.districts.map(d => d.id));
assert.equal(districts.size, 59);
assert.ok(schools.districts.every(d => /^M[-0-9, MZ]+Z$/.test(d.path) && d.name));
assert.ok(schools.schools.length >= 1300);
assert.deepEqual(new Set(schools.schools.map(s => s.district)), new Set([...districts, 93]));
for (const row of schools.schools) {
  assert.ok(row.name && row.level && row.x > 0 && row.y < 0);
  assert.ok(Number.isInteger(row.x) && Number.isInteger(row.y));
}
for (const source of [...schools.sources, ...fees.sources]) {
  assert.match(source.sha256, /^[a-f0-9]{64}$/);
  assert.match(source.retrieved, /^\d{4}-\d{2}-\d{2}$/);
}
console.log('ok', schools.schools.length, 'BC school points, 59 boundaries and francophone board');
