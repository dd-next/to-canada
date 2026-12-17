// Offline examples pin the reviewed edition, including thresholds, exemptions and source scope.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const bundle = buildSync({ entryPoints: ['src/model/immigrationExplorer.ts'], write: false,
  bundle: true, format: 'esm', platform: 'node' });
const {
  CHECKED, FUNDS, ROUTES, candidateSummary, outcome, pathways, proofOfFunds, readCandidate, sanitizeCandidate,
  simplifiedAnswers, simulate, whatIf, writeCandidate,
} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const load = file => JSON.parse(readFileSync('public/data/' + file + '.json', 'utf8'));
const occupations = new Map(load('occupations').map(o => [o.noc, o]));
const programs = new Map(load('programs').map(p => [p.id, p]));
const unknown = sanitizeCandidate(null);
const family = sanitizeCandidate({ noc: '70010', age: 32, english: 8, french: 0, partner: true, family: 3,
  education: 'bachelors', canadianYears: 0, foreignYears: 3, offer: 'none', continuous: true,
  chosen: 'express-entry-fswp', estimate: true });
const result = (id, patch) => outcome(pathways(sanitizeCandidate({ ...family, ...patch })).find(p => p.id === id));
for (const [code, obj] of occupations) assert.equal(obj.teer, +code[1], code);
for (const path of pathways(unknown)) {
  assert.ok(programs.has(path.id));
  assert.ok(programs.get(path.id).links.some(link => link.url === FUNDS[path.id].url), path.id);
  assert.equal(outcome(path), 'unknown');
  for (const rule of path.criteria) assert.match(rule.source, /^https:\/\/www\.canada\.ca\//);
}
assert.equal(result('express-entry-fswp'), 'aligned');
assert.equal(result('express-entry-fswp', { english: 6 }), 'gap');
assert.equal(result('express-entry-fswp', { english: 6, french: null }), 'unknown');
assert.equal(result('express-entry-fswp', { education: 'none' }), 'gap');
assert.equal(result('express-entry-fswp', { continuous: false }), 'gap');
assert.equal(result('express-entry-cec', { recent: true }), 'gap');
assert.equal(result('express-entry-cec', { canadianYears: 2, recent: true, noc: '42202', english: 5 }), 'aligned');
assert.equal(result('express-entry-cec', { canadianYears: 2, recent: true, noc: '70010', english: 5 }), 'gap');
const trade = { tradeYears: true, tradeDocument: true, noc: '62200' };
assert.equal(result('express-entry-fstp', trade), 'aligned');
assert.equal(result('express-entry-fstp', { ...trade, english: 4 }), 'unknown');
for (const noc of ['72600', '93200']) assert.equal(result('express-entry-fstp', { ...trade, noc }), 'gap');
const offer = { offer: 'aip', offerNoc: '70010', related: true, education: 'secondary', english: 5 };
assert.equal(result('aip', offer), 'gap');
assert.equal(result('aip', { ...offer, offerNoc: '42202' }), 'aligned');
assert.equal(result('aip', { ...offer, offerNoc: '65201' }), 'gap');
assert.equal(result('rcip', { ...offer, offer: 'rcip' }), 'gap');
for (const id of ['rcip', 'rural-program']) {
  const rural = { ...offer, offer: id, english: 6 };
  assert.equal(result(id, rural), 'unknown');
  assert.equal(result(id, { ...rural, recommendation: false }), 'gap');
  assert.equal(result(id, { ...rural, recommendation: true }), 'aligned');
  assert.equal(result(id === 'rcip' ? 'rural-program' : 'rcip', { ...rural, recommendation: true }), 'gap');
}
assert.match(FUNDS['rural-program'].url, /rural-immigration-program\/eligibility/);
assert.equal(sanitizeCandidate({ recommendation: true, offer: 'other' }).recommendation, null);
assert.equal(result('fcip', { ...offer, offer: 'fcip' }), 'gap');
assert.equal(result('fcip', { ...offer, offer: 'fcip', french: 5 }), 'aligned');
console.log('ok · Seven federal pathways, missing criteria, NOC exceptions and distinct offer rules');

const tables = {
  ee: [15263, 19001, 23360, 28362, 32168, 36280, 40392, 44504, 48616],
  aip: [3815, 4750, 5840, 7090, 8042, 9070, 10098, 11126, 12154],
  community: [10507, 13080, 16080, 19524, 22143, 24975, 27806, 30637, 33468],
};
for (const id of Object.keys(ROUTES)) {
  assert.ok(FUNDS[id].edition <= CHECKED);
  if (id === 'express-entry-cec') {
    assert.equal(proofOfFunds(id, unknown), 0);
    continue;
  }
  const ee = id.startsWith('express-entry');
  const table = ee ? tables.ee : id === 'aip' ? tables.aip : tables.community;
  table.forEach((amount, i) => assert.equal(proofOfFunds(id, { ...unknown, family: i + 1 }), amount));
  assert.equal(proofOfFunds(id, { ...family, family: 1 }), null);
  assert.equal(proofOfFunds(id, unknown), null);
  assert.equal(proofOfFunds(id, { ...family, workingPermit: true }), ee ? table[2] : 0);
  assert.equal(proofOfFunds(id, { ...family, offer: 'other', authorizedJob: true }), ee ? 0 : table[2]);
}
assert.equal(proofOfFunds('express-entry-fswp', sanitizeCandidate({ ...family, authorizedJob: true })), 23360);
assert.equal(candidateSummary({ ...family, chosen: 'ab-aaip' }).funds, null);
console.log('ok · IRCC tables through nine family members and route-specific exemptions');

assert.equal(simulate(unknown), null);
assert.equal(simulate({ ...family, estimate: false }), null);
assert.equal(simulate({ ...family, foreignYears: null }), null);
assert.equal(simulate(family), 85 + 112 + 4 * 22 + 13 + 25);
assert.equal(simulate({ ...family, english: 0, french: 8 }), 348);
assert.equal(candidateSummary({ ...family, score: 500 }).crs, 500);
assert.deepEqual(candidateSummary(family).programs, ['express-entry-fswp']);
assert.equal(candidateSummary(family).funds, 23360);
const answers = simplifiedAnswers(family);
const copy = structuredClone(answers);
const changes = whatIf(answers);
assert.deepEqual(changes.map(c => c.score), [simulate({ ...family, english: 9 }),
  simulate({ ...family, education: 'two-or-more' }), simulate({ ...family, canadianYears: 1 })]);
assert.equal(changes[0].change, 4 * (29 - 22) + (25 - 13) + (50 - 25));
assert.deepEqual(copy, answers);
assert.equal(whatIf({ ...answers, age: null }).length, 0);
assert.equal(whatIf(simplifiedAnswers({ ...family, education: 'doctorate', english: 10, canadianYears: 5 })).length, 0);
console.log('ok · Scoring assumptions, changes, transferability and caps');

const store = new Map();
globalThis.window = { localStorage: { getItem: k => store.get(k), removeItem: k => store.delete(k), setItem: (k, v) => store.set(k, v) } };
assert.equal(readCandidate(), null);
assert.ok(writeCandidate({ ...family, savings: 25000 }));
assert.deepEqual(readCandidate(), family);
assert.ok(!JSON.stringify([...store.values()]).includes('25000'));
store.set([...store.keys()][0], '{');
assert.equal(readCandidate(), null);
assert.ok(writeCandidate(null));
assert.equal(store.size, 0);
delete globalThis.window;
assert.equal(writeCandidate(family), false);
assert.deepEqual(sanitizeCandidate({ age: -1, family: 3.5, score: 1271, english: 3, chosen: 'https://unsafe',
  offerNoc: '42202', foreignYears: 7, authorizedJob: true }), unknown);
console.log('ok · Explicit save, sanitization, storage errors and clearing');

function citation(data) {
  assert.match(data.url, /^https:\/\//);
  assert.match(data.sha256, /^[a-f0-9]{64}$/);
  assert.ok(data.checked && (!data.edition || data.edition <= data.checked));
}
const directory = load('designated-employers');
assert.deepEqual(directory.map(d => d.names.length), [1589, 24, 150, 49, 166, 38]);
for (const list of directory) {
  citation(list);
  assert.ok(programs.get(list.program)?.links.some(l => l.url === list.url));
  assert.equal(new Set(list.names).size, list.names.length);
  assert.ok(list.names.every(name => name.trim() && !name.includes('P a g e')));
}
const southeast = directory.find(list => list.program === 'rcip-steinbach');
assert.ok(['1st Choice Convenience', 'HyLife Ltd.', 'WS Steel'].every(n => southeast.names.includes(n)));
assert.ok(!southeast.names.some(n => /@|PO Box|www\./.test(n)));
const rural = directory.find(list => list.program === 'rcip-timmins');
const french = directory.find(list => list.program === 'fcip-timmins');
assert.ok(rural.names.includes('Extendicare (Timmins)') && french.names.includes('Extendicare (Timmins)'));
assert.ok(!rural.names.includes('Val Albert Motors') && french.names.includes('Val Albert Motors'));
assert.ok(french.names.includes('Caisse Alliance [not hiring]'));
const { rounds, targets } = load('provincial-draws');
assert.deepEqual(rounds.map(group => [group.province, group.rows.length]), [['AB', 101], ['BC', 52]]);
for (const group of rounds) {
  citation(group);
  group.rows.forEach((row, i) => {
    assert.ok(row.date <= (group.rows[i - 1]?.date ?? group.edition));
    assert.match(row.invitations, /^(?:[1-9]\d*|<5|Less than 10)$/);
    assert.ok(row.score === null ? row.criteria.includes('Minimum wage') : row.score > 0);
  });
}
assert.equal(rounds[0].rows[0].score, 57);
assert.equal(rounds[1].rows[1].score, 123);
assert.equal(rounds[1].rows[4].invitations, '<5');
assert.match(rounds[1].rows[4].criteria, /32104/);
citation(targets);
const codes = Object.values(targets.groups).flat();
assert.equal(new Set(codes).size, 45);
assert.ok(codes.every(code => occupations.has(code)));
assert.deepEqual(targets.groups.Childcare, ['42202']);
console.log('ok · 2,016 employer listings, 153 worker draw groups and 45 priority NOCs');
