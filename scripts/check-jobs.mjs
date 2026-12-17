// Occupation links and the Jobs directory must agree on phrase, scope and expiry.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const js = buildSync({
  stdin: {
    contents: `export { pickDirectoryLink } from './src/components/occupation/OpeningsSection';
               export { jobSearch, isListed, possibleRepeats } from './src/components/jobs/search';`,
    resolveDir: process.cwd(),
  },
  define: { 'import.meta.env': '{}' },
  format: 'esm', bundle: true, platform: 'node', write: false,
}).outputFiles[0].text;
const { jobSearch, pickDirectoryLink, isListed, possibleRepeats } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const occupations = JSON.parse(readFileSync('public/data/occupations.json', 'utf8'));
const occupation = (noc) => occupations.find((entry) => entry.noc === noc);
const now = Date.parse('2026-12-11T23:57:05Z');
const waterloo = { id: 'kitchener-waterloo' };
const job = { retrievedAt: new Date(now).toISOString(), title: 'Software Engineer II', employer: 'Example', location: 'Waterloo, ON', placeIds: [waterloo.id] };
const expired = { ...job, validThrough: new Date(now).toISOString() };
assert.equal(isListed(expired, now), false);
const week = 7 * 86_400_000;
assert.equal(isListed(job, now + week - 1), true);
assert.equal(isListed(job, now + week), false);
assert.equal(isListed({ ...job, validThrough: '2027-01-05T00:00:00Z' }, now + week, waterloo.id), false);
assert.equal(isListed({ ...job, retrievedAt: 'unknown' }, now), false);
const related = [{ ...job, repeatGroup: 'a' }, { ...expired, repeatGroup: 'a' }, job];
assert.equal(possibleRepeats(related).total, 1);
assert.equal(possibleRepeats(related).includes(job), false);
assert.equal(possibleRepeats(related.filter((row) => isListed(row, now))).includes(related[0]), false);
assert.equal(jobSearch('water', false)(job), true);
assert.equal(jobSearch('water', true)(job), false);
assert.equal(jobSearch('software engineer', true)({ ...job, title: 'Software Engineering Intern' }), false);
assert.equal(jobSearch('software engineer', true)({ ...job, title: 'Software-Engineer (contract)' }), true);
assert.equal(pickDirectoryLink(occupation('92101'), null, [job, { ...job, title: 'Project Manager – Water' }], now), null);
assert.equal(pickDirectoryLink(occupation('12012'), null, [{ ...job, title: 'Food Service Supervisor' }], now), null);
const postings = [job, expired, { ...job, location: 'Toronto, ON', placeIds: ['toronto'] }];
const link = pickDirectoryLink(occupation('21231'), waterloo, postings, now);
assert.equal(link.count, 1);
const params = new URL(link.href, 'https://example.com').searchParams;
assert.equal(params.get('titleOnly'), '1');
assert.equal(params.get('area'), waterloo.id);
const matching = jobSearch(params.get('q'), params.get('titleOnly') === '1');
assert.deepEqual(postings.filter((p) => isListed(p, now, params.get('area')) && matching(p)), [job]);
const nationwide = pickDirectoryLink(occupation('21231'), { id: 'calgary' }, postings, now);
assert.equal(nationwide.scoped, false);
assert.equal(nationwide.count, 2);
const ece = pickDirectoryLink(occupation('42202'), null, [{ ...job, fields: ['ece'] }, { ...expired, fields: ['ece'] }], now);
assert.equal(ece.href, '/jobs?field=ece');
assert.equal(ece.count, 1);
console.log('ok occupation search links, title matches, city scope and deadlines');

const local = { ...job, placeIds: [], location: 'Red Deer, Alberta · Whistler, BC, Canada' };
assert.equal(isListed(local, now, 'red-deer'), true);
assert.equal(isListed(local, now, 'whistler'), true);
assert.equal(isListed({ ...local, validThrough: new Date(now).toISOString() }, now, 'whistler'), false);
for (const location of ['Whistler', 'Whistler, AB', 'North Whistler, BC', 'Whistler · Vancouver, BC', 'Remote, Canada']) {
  assert.equal(isListed({ ...local, location }, now, 'whistler'), false, location);
}
