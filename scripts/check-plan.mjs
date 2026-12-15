// Run from the repository root. No browser, network access or saved personal data needed.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSync } from 'esbuild';

const out = mkdtempSync(join(tmpdir(), 'nw-plan-'));
try {
  buildSync({ stdin: { contents: `
    export * from './src/model/plan';
    export { sanitizeCandidate } from './src/model/immigrationExplorer';
    export { buildModel, sanitizeScenario } from './src/components/budget/scenario';
    export { pickHref, cleanPicks } from './src/components/plan/picks';
    export { index as coreIndex } from './src/data/core';
  `, resolveDir: process.cwd(), loader: 'ts' }, outfile: join(out, 'checks.mjs'),
  bundle: true, format: 'esm', platform: 'node', define: { 'import.meta.env': '{}' }, logLevel: 'error' });
  const { readBook, savePlan, removePlan, asDraft, localServices, tasksFor, deadline, validDay, summarize,
    sanitizeScenario, buildModel, sanitizeCandidate, pickHref, cleanPicks, coreIndex } = await import(join(out, 'checks.mjs'));
  const load = name => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'));
  const core = coreIndex({}, load('places'), load('metrics'), load('observations'), load('sources'));
  const place = core.placeById.get('calgary');
  const scenario = sanitizeScenario({
    placeId: place.id, household: 3, childCount: 1, unit: '2 bedroom', savings: 25000,
    noc: '21222', secondNoc: '42202', earners: [{ gross: 82000, startMonth: 2 }, { gross: 45000, startMonth: 4 }],
    taxYear: 2027, autoDeposit: true, user: { childcare: 326.25 }, oneTime: { travel: 2100 },
  });
  const candidate = sanitizeCandidate({ age: 32, english: 8, partner: true, noc: '21222', family: 3 });
  const model = buildModel(core, place, scenario);
  const totals = summarize(model);
  assert.equal(totals.income, model.inputs.takeHomeMonthly);
  assert.equal(totals.spending, model.result.monthlySpending);
  assert.equal(totals.upfront, model.result.oneTimeTotal);
  assert.equal(totals.balance, model.result.monthlyBalance);
  assert.equal(model.year.months[0].income, 0);
  assert.ok(model.year.months[2].income > 0 && model.year.months[2].income < totals.income);
  for (const [month, field] of [[3, 'third'], [6, 'sixth'], [12, 'final']]) {
    assert.equal(totals[field], model.year.months[month - 1].savings);
    assert.ok(Number.isFinite(totals[field]));
  }
  const unknown = summarize(buildModel(core, null, sanitizeScenario({})));
  assert.equal(unknown.spending, null);
  assert.equal(unknown.final, null);
  console.log('ok budget values, staggered pay, missing costs and savings at 3, 6 and 12 months');

  assert.equal(validDay('2027-02-29'), false);
  assert.equal(deadline('2028-03-01', -1), '2028-02-29');
  assert.equal(deadline('2027-12-31', 7), '2028-01-07');
  assert.equal(deadline('', 30), '');
  const picks = cleanPicks([null, {}, { kind: 'job', id: 'one', label: 'Old' },
    { kind: 'job', id: 'one', label: 'New' }, { kind: 'program', id: 'two&income=1', label: 'Route' }]);
  assert.equal(picks.length, 2);
  assert.equal(picks[0].label, 'New');
  assert.equal(pickHref(picks[1]), '/immigration/programs?program=two%26income%3D1');
  const first = {
    name: 'Calgary', id: 'sample-a', arrival: '2028-02-29', savedAt: '2027-09-01', sourceDate: '2027-08-31',
    done: ['care'], custom: [{ id: 'custom-one', phase: 2, label: 'Meet a teacher' }],
    deadlines: { 'custom-one': '2028-03-12' }, picks, totals, candidate, scenario,
  };
  const tasks = tasksFor(scenario, candidate, asDraft(first));
  assert.deepEqual([...new Set(tasks.map(t => t.phase))], [0, 1, 2, 3]);
  assert.equal(tasks.find(t => t.id === 'care').complete, true);
  assert.equal(tasks.find(t => t.id === 'custom-one').due, '2028-03-12');
  assert.equal(tasks.find(t => t.id === 'bank').due, '2028-03-07');
  const changed = tasksFor({ ...scenario, buying: true, student: true }, null, asDraft({ ...first, arrival: '2028-04-01' }));
  assert.equal(changed.find(t => t.id === 'bank').due, '2028-04-08');
  assert.equal(changed.find(t => t.id === 'custom-one').due, '2028-03-12');
  assert.ok(changed.some(t => t.id === 'buy') && changed.some(t => t.id === 'study'));
  assert.ok(!changed.some(t => t.id === 'rent' || t.id === 'language'));
  console.log('ok local links, checklist phases, personal tasks, completion, fixed and suggested dates');

  const second = { ...first, name: 'Option B', id: 'sample-b', picks: [], candidate: null };
  const book = savePlan(savePlan(readBook(null), first), second);
  const updated = savePlan(book, { ...second, name: 'Updated' });
  const stored = readBook(JSON.parse(JSON.stringify(updated)));
  assert.deepEqual(stored, updated);
  assert.equal(stored.saved.length, 2);
  assert.deepEqual(stored.saved[1], first);
  assert.equal(stored.draft.name, 'Updated');
  assert.equal(removePlan(stored, first.id).draft.active, second.id);
  assert.deepEqual(removePlan(stored, second.id).draft, readBook(null).draft);
  const broken = readBook({ saved: [null, {}, { ...second, totals: { final: '0' } }],
    draft: { active: 'missing', arrival: '2028-02-30', custom: [null, {}], done: [null], deadlines: { care: 'bad' } } });
  assert.deepEqual(broken.draft, readBook(null).draft);
  assert.equal(broken.saved.length, 1);
  assert.equal(broken.saved[0].totals.final, null);
  console.log('ok independent snapshots, update, reload, deletion and malformed browser records');

  const service = { state: 'current', name: 'Example', jurisdiction: 'Calgary', coverage: { kind: 'municipal' } };
  const suggestions = localServices([
    { ...service, category: 'health' }, { ...service, category: 'health', name: 'Other' },
    { ...service, category: 'school-board' }, { ...service, category: 'transit', jurisdiction: 'Calgary South' },
    { ...service, category: 'education', state: 'retired' },
    { ...service, category: 'utilities', coverage: { kind: 'regional' } },
    { ...service, category: 'housing', jurisdiction: 'Alberta', coverage: { kind: 'provincial_territorial' } },
  ], place, scenario);
  assert.deepEqual(suggestions.map(s => s.category), ['school-board', 'health', 'housing']);
  const provincial = { ...service, jurisdiction: 'Alberta', coverage: { kind: 'provincial_territorial' } };
  const practical = localServices([
    { ...service, category: 'school-board', name: 'Board open data' },
    { ...service, category: 'school-board', name: 'Find Your School' },
    { ...service, category: 'health', name: 'Local beach monitoring' },
    { ...provincial, category: 'health', name: 'Health811' },
    { ...provincial, category: 'education', name: 'Alberta Student Aid' },
    { ...provincial, category: 'education', name: 'Childcare Search' },
  ], place, scenario);
  assert.deepEqual(practical.map(s => s.name), ['Find Your School', 'Childcare Search', 'Health811']);
  console.log('ok current municipal and provincial services, distinct categories and household priorities');
} finally {
  rmSync(out, { recursive: true, force: true });
}
