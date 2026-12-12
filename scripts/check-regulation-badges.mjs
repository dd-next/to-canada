// Jobs-page licensing badges: the matcher must not put a requirement on roles it does not cover.
// Run: node scripts/check-regulation-badges.mjs (uses the committed public/data snapshot)
import { buildSync } from 'esbuild';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const out = mkdtempSync(join(tmpdir(), 'nw-reg-'));
buildSync({ entryPoints: ['src/lib/regulation.ts'], outfile: join(out, 'regulation.mjs'), format: 'esm', platform: 'node', bundle: true, logLevel: 'error' });
const lib = await import(join(out, 'regulation.mjs'));
const table = JSON.parse(readFileSync('public/data/regulation.json', 'utf8'));
const jobs = JSON.parse(readFileSync('public/data/jobs.json', 'utf8')).postings;
const places = new Map(JSON.parse(readFileSync('public/data/places.json', 'utf8')).map((p) => [p.id, p]));

let badges = 0;
for (const job of jobs) {
  const target = lib.regulationTarget(job);
  if (!target) continue;
  const records = lib.recordsFor(table, target.noc, target.variant);
  for (const province of lib.postingProvinces(job, places)) {
    const record = records.find((r) => r.jurisdiction === province);
    if (!record || !lib.recordAppliesToRole(record, job.title) || !lib.badgeText(table, record)) continue;
    badges++;
    if (province === 'ON' && target.noc === '42202')
      assert.ok(!/assistant|\bECA\b/i.test(job.title), `Ontario ECE badge on an assistant role: ${job.title}`);
    if (target.variant === 'cannabis-retail-store-worker')
      assert.ok(job.collections.includes('sndl-cannabis-careers') && /keyholder|store (supervisor|manager)|budtender/i.test(job.title), `cannabis badge on a non-store role: ${job.title}`);
  }
}
assert.ok(badges > 0, 'expected some badges');
// Unit cases
const on = table.records.find((r) => r.noc === '42202' && r.jurisdiction === 'ON');
const bc = table.records.find((r) => r.noc === '42202' && r.jurisdiction === 'BC');
assert.equal(lib.recordAppliesToRole(on, 'Early Childhood Assistant (ECA)'), false);
assert.equal(lib.recordAppliesToRole(on, null), false);
assert.equal(lib.recordAppliesToRole(on, 'Registered Early Childhood Educator (RECE)'), true);
assert.equal(lib.recordAppliesToRole(bc, 'Early Childhood Assistant'), true);
assert.equal(lib.regulationTarget({ title: 'Supervisor', collections: ['sndl-cannabis-careers'], fields: ['cannabis'] }), null);
console.log(`ok regulation badges (${badges} badges checked over ${jobs.length} postings)`);

for (const province of ['YT', 'PE']) {
  const educator = lib.recordsFor(table, '42202').find(r => r.jurisdiction === province);
  assert.equal(lib.recordAppliesToRole(educator, 'Early Childhood Assistant'), false);
  assert.equal(lib.recordAppliesToRole(educator, 'Early Childhood Educator'), true);
}
const ntOccupationalTherapist = lib.recordsFor(table, '31203').find(r => r.jurisdiction === 'NT');
assert.equal(lib.badgeText(table, ntOccupationalTherapist), null);
assert.equal(lib.recordsFor(table, '72200').length, 0, 'Trade findings must remain variant-specific');
assert.equal(lib.recordsFor(table, '72200', 'trade-72200').length, 13);
