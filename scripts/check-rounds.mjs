import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const temporary = mkdtempSync(join(tmpdir(), 'northward-rounds-'));
try {
  const outfile = join(temporary, 'model.mjs');
  buildSync({ entryPoints: ['src/components/rounds/model.ts'], outfile, bundle: true, format: 'esm', platform: 'node' });
  const { getRounds, filterRounds } = await import(pathToFileURL(outfile));

  const entry = (round, date, category) => ({ type: 'express_entry', draw: { round, date, category } });
  const ids = (rows) => rows.map(({ draw }) => draw.round);
  const v1 = 'Trade occupations (Version 1)';
  const v2 = 'Trade occupations (Version 2)';
  const rows = getRounds([
    entry('91a', '2025-01-01', v1),
    entry('9', '2025-01-01', v1),
    entry('1', '2026-01-01', v2),
    entry('91b', '2025-01-01', v2),
    entry('12', '2025-01-01', v2),
    { type: 'news', draw: { round: 'unrelated' } },
    { type: 'express_entry' },
  ]);
  assert.deepEqual(ids(rows), ['1', '91b', '91a', '12', '9']);
  assert.deepEqual(ids(filterRounds(rows, v2, '2025')), ['91b', '12']);
  assert.deepEqual(ids(filterRounds(rows, v2, '')), ['1', '91b', '12']);
  assert.deepEqual(ids(filterRounds(rows, '', '2026')), ['1']);
  assert.deepEqual(filterRounds(rows, '', ''), rows);
  assert.deepEqual(filterRounds(rows, 'Trade occupations', ''), []);
  assert.deepEqual(filterRounds(rows, '', '20'), []);

  const feed = JSON.parse(readFileSync('public/data/updates.json', 'utf8'));
  const source = feed.sources.find(({ id }) => id === 'ircc-express-entry');
  const rounds = getRounds(feed.entries);
  assert.equal(rounds.length, source.count);
  assert.equal(rounds[0].draw.date, source.coverageEnd);
  assert.equal(rounds.at(-1).draw.date, source.coverageStart);
  const splitRound = rounds.filter(({ draw }) => draw.round === '91a' || draw.round === '91b');
  assert.deepEqual(ids(splitRound), ['91b', '91a']);
  for (const { draw } of splitRound) {
    const selection = filterRounds(rounds, draw.category, draw.date.slice(0, 4));
    assert.deepEqual(ids(selection.filter((row) => row.draw.date === draw.date)), [draw.round]);
  }
  console.log(`Express Entry history verified against ${rounds.length} published rounds, including 91a and 91b.`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
