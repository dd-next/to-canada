// Run with node scripts/check-careers.mjs. Uses checked-in snapshots and deterministic fixtures.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const js = buildSync({
  stdin: {
    contents: `export * from './src/model/careers';
    export { payroll } from './src/model/payroll';
    export { DEFAULT_SCENARIO, publicBudgetParams, buildModel } from './src/components/budget/scenario';
    export { withMunicipalities } from './src/data/explorer';
    export { index } from './src/data/core';`,
    resolveDir: process.cwd(),
  },
  define: { 'import.meta.env': '{}' },
  format: 'esm', bundle: true, platform: 'node', write: false,
}).outputFiles[0].text;
const { careerCities, offerBudget, employerRanking, provincialCareers, payroll, DEFAULT_SCENARIO, publicBudgetParams,
  buildModel, withMunicipalities, index } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const load = name => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'));
const core = withMunicipalities(index(...['manifest', 'places', 'metrics', 'observations', 'sources'].map(load)));
const wages = load('wages'), outlooks = load('outlooks');
const occupations = load('occupations');
const ids = new Set(occupations.map(o => o.noc));
for (const o of occupations) {
  const links = o.relatedNocs ?? [];
  assert.equal(new Set(links).size, links.length);
  assert.ok(links.every(id => id !== o.noc && ids.has(id)));
}
assert.ok(occupations.find(o => o.noc === '21222').examples.includes('information technology (IT) project manager'));
assert.ok(occupations.find(o => o.noc === '42202').relatedNocs.includes('41221'));
const jurisdictions = provincialCareers('42202', wages, outlooks, 2026);
assert.equal(jurisdictions.length, 13);
for (const [province, key] of Object.entries({ PE: '1110', YT: '6010', NT: '6110', NU: '6210' })) {
  const annual = jurisdictions.find(r => r.province === province).annual;
  const median = wages.byNoc['42202'][key]?.[1] ?? null;
  assert.equal(annual, median === null ? null : Math.round(median * 37.5 * 52 * 100) / 100);
}
console.log('ok NOC cross-references, project manager examples and province-equivalent economic regions');

const base = { ...DEFAULT_SCENARIO, household: 3, childCount: 1, noc: '21222', secondNoc: '42202',
  savings: 25000, unit: '2 bedroom', income: 4000, taxYear: 2026, oneTime: { travel: 1250 }, user: { childcare: 420 },
  earners: [{ gross: 70000, startMonth: 2 }, { gross: 35000, startMonth: 4 }] };
const rows = careerCities(core, base, wages, outlooks);
assert.equal(rows.length, core.places.length);
assert.ok(rows.some(r => !r.reason));
assert.deepEqual(careerCities(core, { ...base, noc: null }, wages, outlooks), []);
for (const row of rows) {
  assert.equal(row.roles.length, 2);
  assert.equal(row.scenario.household, 3);
  assert.deepEqual(row.scenario.earners.map(e => e.startMonth), [2, 4]);
  assert.equal(row.scenario.income, null);
  assert.equal(row.scenario.savings, base.savings);
  const budget = buildModel(core, row.place, row.scenario);
  assert.equal(row.expenses, budget.result.missingRequiredRecurring.length ? null : budget.result.monthlySpending);
  if ('earners' in DEFAULT_SCENARIO) {
    assert.equal(row.income, budget.inputs.takeHomeMonthly);
    assert.equal(row.balance, budget.result.monthlyBalance);
    if (budget.year) assert.equal(budget.year.months[3].balance, row.balance);
  }
  if (row.expenses === null || row.roles.some(r => r.monthly === null)) assert.equal(row.balance, null);
  if (row.roles.some(r => !r.outlook || r.outlook.fallback)) assert.ok(row.reason);
  if (!row.reason) assert.ok(Number.isFinite(row.balance));
}
const ranked = rows.filter(r => !r.reason);
assert.deepEqual(ranked, rows.slice(0, ranked.length));
assert.ok(ranked.every((row, i) => !i || ranked[i - 1].weaker > row.weaker ||
  (ranked[i - 1].weaker === row.weaker && ranked[i - 1].stronger >= row.stronger)));
const fallback = { ...outlooks, byNoc: { ...outlooks.byNoc, '42202': { AB: 4 } } };
const place = id => core.placeById.get(id);
const missing = careerCities(core, base, wages, fallback).find(r => r.place.id === 'calgary');
assert.equal(missing.reason, 'Missing regional outlook');
const absent = careerCities(core, base, { ...wages, byNoc: { '21222': wages.byNoc['21222'] } }, outlooks);
assert.ok(absent.every(r => r.income === null && r.balance === null && r.reason));
assert.equal(base.income, 4000);
console.log('ok dual occupation ranking, missing observations, shared costs and start months');

const gross = [104800, 56000];
const a = offerBudget(core, base, place('calgary'), gross);
const b = offerBudget(core, base, place('toronto'), gross);
assert.deepEqual(a.pay, gross.map(value => payroll(value, 'AB', 2026).monthly));
assert.notEqual(a.income, b.income);
assert.equal(a.balance, (Math.round(a.income * 100) - Math.round(a.expenses * 100)) / 100);
assert.notEqual(a.income, payroll(gross[0] + gross[1], 'AB', 2026).monthly);
assert.equal(offerBudget(core, base, a.place, [104800, 0]).income, a.pay[0]);
assert.equal(offerBudget(core, base, a.place, [104800, null]).income, null);
assert.equal(offerBudget(core, { ...base, household: 1 }, a.place, gross).scenario.household, 3);
assert.equal(offerBudget(core, { ...base, childCount: 5 }, a.place, gross).fits, false);
const params = publicBudgetParams(a.scenario).toString();
for (const amount of [...gross, base.savings, a.income, a.balance]) assert.ok(!params.includes(String(amount)));
console.log('ok offer payroll, affordability, household size and private fields');

const now = Date.parse('2026-12-15T00:00:00Z');
const posting = { employer: 'A & C', title: 'Office Manager', placeIds: ['calgary'], fields: ['project'], international: { quote: 'Apply from abroad' } };
const jobs = [posting, { ...posting, title: 'Project Manager' }, { ...posting, employer: 'B' },
  { ...posting, international: null }, { ...posting, validThrough: new Date(now).toISOString() }, { ...posting, placeIds: ['edmonton'] }];
const groups = employerRanking(jobs, now, { area: 'calgary', international: true });
assert.deepEqual(groups.map(g => [g.name, g.jobs.length]), [['A & C', 2], ['B', 1]]);
assert.equal(new URL(groups[0].lmia, 'https://example.org').searchParams.get('q'), 'A & C');
assert.equal(employerRanking(jobs, now, { query: 'project manager' })[0].jobs.length, 1);
assert.deepEqual(employerRanking(jobs, now, { field: 'ece' }), []);
console.log('ok employer grouping, search dimensions, expiry, LMIA name search and overseas evidence');

const vacancies = load('vacancies'), history = vacancies.occupationHistory;
assert.equal(history.periods.length, 5);
assert.equal(history.periods.at(-1), vacancies.occupationPeriod);
assert.equal(history.periods[0].slice(5), history.periods.at(-1).slice(5));
assert.deepEqual(new Set(Object.keys(history.byNoc)), ids);
let published = 0;
for (const series of Object.values(history.byNoc)) {
  assert.deepEqual(new Set(Object.keys(series)), new Set(['CA', ...jurisdictions.map(r => r.province)]));
  for (const [values, quality] of Object.values(series)) {
    assert.equal(values.length, history.periods.length);
    assert.equal(quality.length, history.periods.length);
    values.forEach((value, i) => {
      if (value === null) assert.match(quality[i], /^[Fx.]$/);
      else {
        assert.ok(Number.isInteger(value) && value >= 0 && value % 5 === 0);
        assert.match(quality[i], /^[ABCDE]$/);
        published++;
      }
    });
  }
}
assert.ok(published > 0);
const q = history.periods.indexOf('2026-Q2');
if (q !== -1) {
  assert.equal(history.byNoc['42202'].AB[0][q], 680);
  assert.equal(history.byNoc['42202'].PE[0][q], null);
  assert.equal(history.byNoc['42202'].PE[1][q], 'F');
}
console.log('ok', published, 'published vacancy observations with quality codes; suppressed values stay missing');
