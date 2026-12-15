// Exercise actual scenario storage, the real municipality joins and the pure cash-flow model.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const bundle = buildSync({
  stdin: { contents: `
    export * from './src/components/budget/scenario';
    export * from './src/model/payroll';
    export * from './src/model/deposits';
    export * from './src/model/localCosts';
    export * from './src/lib/navigation';
    export { index } from './src/data/core';
    export { withMunicipalities } from './src/data/explorer';
  `, resolveDir: process.cwd(), loader: 'ts' },
  write: false, bundle: true, format: 'esm', platform: 'node', define: { 'import.meta.env': '{}' },
});
const { DEFAULT_SCENARIO, buildModel, decodeScenario, encodeScenario, hasSharedNumbers, stripSharedNumbers,
  sanitizeScenario, publicBudgetParams, withNavigationContext, payroll, depositLimit, depositRules, northernRent, moveInRent, fares,
  drivingCost, powerExample, index, withMunicipalities } =
    await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const load = name => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'));
const core = withMunicipalities(index(...['manifest', 'places', 'metrics', 'observations', 'sources'].map(load)));
const model = (id, s) => buildModel(core, core.placeById.get(id), s);
const earners = [{ gross: 90000, startMonth: 2 }, { gross: 45000, startMonth: 4 }];
const family = { ...DEFAULT_SCENARIO, household: 3, childCount: 1, earners, savings: 25000,
  secondNoc: '42202', user: { childcare: 300 }, oneTime: { travel: 2000 } };

for (const taxYear of [2026, 2027]) {
  const incomes = new Map();
  for (const place of core.places) {
    const { inputs, year } = model(place.id, { ...family, taxYear });
    const [first, second] = earners.map(e => payroll(e.gross, place.province, taxYear).monthly);
    const sum = Math.round((first + second) * 100) / 100;
    assert.equal(inputs.takeHomeMonthly, sum);
    if (year) {
      assert.equal(year.months.length, 12);
      assert.deepEqual(year.months.slice(0, 4).map(m => m.income), [0, first, first, sum]);
    }
    assert.equal(model(place.id, { ...family, earners: [], income: 5100 }).inputs.takeHomeMonthly, 5100);
    incomes.set(place.province, sum);
  }
  assert.equal(incomes.size, 13);
  assert.notEqual(incomes.get('QC'), incomes.get('ON'));
}
console.log('ok · independent payroll by place, both years, both start months and manual mode');

const manual = { ...DEFAULT_SCENARIO, rent: { key: '|1 bedroom', value: 1500 }, savings: 25000,
  mbm: { food: 500, transport: 200, clothing: 100, communication: 100, other: 100 },
  income: 4000, incomeStartMonth: 4, oneTime: { travel: 3000 }, payChange: 10, rentChange: 20 };
const timeline = buildModel(core, null, manual).year;
assert.equal(timeline.months[0].savings, 19500);
assert.equal(timeline.months[2].savings, 14500);
assert.equal(timeline.months[5].savings, 19000);
assert.deepEqual(timeline.months[6], { month: 7, income: 4400, spending: 2800, balance: 1600, savings: 20600 });
assert.equal(timeline.finalSavings, 28600);
assert.equal(timeline.requiredSavings, 10500);
assert.equal(timeline.lowestSavings, 14500);
for (const months of [1, 3, 6]) {
  const year = buildModel(core, null, { ...manual, incomeStartMonth: months + 1, savings: 1000 }).year;
  assert.equal(year.requiredSavings, 3000 + months * 2500);
  assert.equal(year.lowestSavings, 1000 - year.requiredSavings);
}
const withoutSavings = buildModel(core, null, { ...manual, savings: null }).year;
assert.equal(withoutSavings.requiredSavings, 10500);
assert.equal(withoutSavings.finalSavings, null);
assert.equal(withoutSavings.lowestSavings, null);
assert.ok(withoutSavings.months.every(m => m.savings === null));
assert.equal(buildModel(core, null, { ...manual, income: null }).year, null);
assert.equal(buildModel(core, null, { ...manual, rent: null }).year, null);
assert.equal(buildModel(core, null, { ...manual, income: 0 }).year.finalSavings, -9800);
assert.equal(model('toronto', { ...family, earners: [{ gross: null, startMonth: 1 }] }).year, null);
const changed = model('toronto', { ...family, payChange: -20 }).year.months[6];
assert.equal(changed.income, Math.round((payroll(72000, 'ON', 2026).monthly + payroll(36000, 'ON', 2026).monthly) * 100) / 100);
const immediate = buildModel(core, null, { ...manual, incomeStartMonth: 1, savings: 0 }).year;
assert.equal(immediate.requiredSavings, 3000);
assert.equal(immediate.lowestSavings, -3000);
console.log('ok · monthly cash flow, minimum reserves, six-month stress changes, missing and zero values');

for (const code of Object.keys(depositRules)) assert.match(depositRules[code].url, /^https:\/\//);
assert.equal(depositLimit('BC', 1000.01), 500);
assert.equal(depositLimit('ON', 1000), 1000);
assert.equal(depositLimit('NL', 1000), 750);
assert.equal(depositLimit('QC', null), 0);
assert.equal(depositLimit('AB', null), null);
assert.equal(depositLimit(undefined, 1000), null);
const reserve = { ...family, autoDeposit: true, oneTime: { deposit: 1723, travel: 2000 } };
for (const [id, factor] of [['toronto', 1], ['vancouver', 0.5], ['montreal', 0]]) {
  const calculated = model(id, reserve);
  assert.equal(calculated.result.oneTimeTotal, 2000 + calculated.rent.value * factor);
}
const owned = model('toronto', { ...reserve, buying: true, rentChange: 100, user: {
  mortgage: 1600, home_insurance: 100, property_tax: 300, upkeep: 100 }, oneTime: { deposit: 1723, down_payment: 10000, closing: 1000 } });
assert.equal(owned.result.oneTimeTotal, 11000);
assert.equal(owned.year.months[0].spending, owned.year.months[11].spending);
const transit = model('calgary', { ...family, itemizedTransport: true, user: {
  transit: fares.calgary.amount, driving: drivingCost(1200, 8, 1.65, 100), car_payment: 150, auto_insurance: 100 } });
assert.equal(transit.inputs.recurring.some(l => l.id === 'transport'), false);
assert.equal(transit.inputs.recurring.find(l => l.id === 'user_driving').amount, 258.40);
assert.equal(powerExample('toronto', 'ON').estimate(1100).toFixed(2), '125.20');
assert.equal(powerExample('winnipeg', 'MB').estimate(500).toFixed(2), '59.69');
assert.equal(powerExample('vancouver', 'BC').estimate(500), 71);
assert.equal(powerExample('halifax', 'NS'), null);
assert.equal(northernRent('whitehorse', '1 bedroom').value, 1332);
assert.equal(northernRent('iqaluit', '2 bedroom').value, 3025);
assert.equal(northernRent('iqaluit', '3 bedroom+'), null);
for (const id of ['whitehorse', 'iqaluit']) {
  const value = northernRent(id, '1 bedroom').value;
  for (const rentBasis of ['asking', 'cmhc']) {
    assert.equal(model(id, { ...family, rentBasis }).rent.value, null);
  }
  const chosen = { ...family, rent: { key: id + '|1 bedroom', value } };
  assert.ok(model(id, chosen).year);
  assert.equal(model(id, { ...chosen, rentBasis: 'cmhc' }).year, null);
}
const samples = [];
for (const place of core.places) {
  for (const unit of ['Studio', '1 bedroom', '2 bedroom', '3 bedroom+']) {
    const listed = model(place.id, { ...family, unit }).rent;
    const survey = model(place.id, { ...family, unit, rentBasis: 'cmhc' }).rent;
    const reference = moveInRent(place.id, listed);
    assert.deepEqual(reference, moveInRent(place.id, survey));
    if (reference?.source.includes('6.0')) samples.push(reference);
    if (survey.sourced) {
      const stale = { ...survey, sourced: { ...survey.sourced, period: '1900-10' } };
      assert.equal(moveInRent(place.id, stale), null);
    }
  }
}
if (load('sources').find(row => row.id === 'cmhc-rms-2026')) {
  assert.equal(samples.length, 149);
  const move = (id, unit) => moveInRent(id, model(id, { ...family, unit }).rent);
  assert.equal(move('toronto', '2 bedroom').value, 2446);
  assert.equal(move('ottawa', '1 bedroom').value, 1738);
  assert.equal(move('gatineau', '1 bedroom').value, 1538);
  assert.equal(move('nanaimo', '2 bedroom').value, 2265);
  assert.equal(move('st-johns', '2 bedroom'), null);
  assert.match(move('halifax', 'Studio').note, /Halifax/);
  assert.match(move('nanaimo', 'Studio').note, /caution/);
}
console.log('ok · deposit limits, ownership, itemized car costs and opt-in northern rentals');

const invalid = sanitizeScenario({ ...family, household: 2, earners: [{ gross: -1, startMonth: 13 }, ...earners],
  taxYear: 2099, rentChange: 101, payChange: -101 });
assert.deepEqual(invalid.earners, [{ gross: null, startMonth: 1 }]);
assert.equal(invalid.secondNoc, null);
assert.equal(invalid.taxYear, 2026);
assert.equal(invalid.payChange, 0);
assert.equal(invalid.rentChange, 0);
assert.equal(sanitizeScenario({ ...family, household: 1 }).childCount, null);
assert.deepEqual(sanitizeScenario(family), family);
assert.deepEqual(decodeScenario(encodeScenario(manual), family), manual);
const shared = encodeScenario({ ...reserve, taxYear: 2027, rentChange: -5, payChange: 10 });
assert.equal(shared.has('o_deposit'), false);
assert.equal(shared.get('fy_gross'), '90000,45000');
assert.ok(hasSharedNumbers(shared));
assert.doesNotMatch(shared.toString(), /42202|childCount/);
const received = decodeScenario(shared, DEFAULT_SCENARIO);
assert.deepEqual(received.earners, family.earners);
assert.equal(received.autoDeposit, true);
assert.equal(received.taxYear, 2027);
assert.equal(received.rentChange, -5);
assert.equal(received.payChange, 10);
assert.deepEqual(decodeScenario(publicBudgetParams(family), family), family);
for (const path of ['/budget', '/compare', '/find-my-city']) {
  assert.doesNotMatch(withNavigationContext(path, shared), /25000|90000|45000|fy_/);
}
stripSharedNumbers(shared);
assert.equal(hasSharedNumbers(shared), false);
assert.doesNotMatch(shared.toString(), /25000|90000|45000|fy_/);
console.log('ok · legacy scenarios, household bounds, explicit sharing and ordinary navigation');
