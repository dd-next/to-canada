// Run against the production preview. Simulate outages without changing the published snapshot.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.NORTHWARD_BROWSER_BASE || 'http://127.0.0.1:4173';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const names = ['Maple Jobs', 'Prairie Careers', 'Coastal Jobs', 'Northern Careers'];
    const sources = Object.fromEntries(names.map((name, i) => [`board-${i}`, { name, url: `https://example.org/${i}` }]));
    await page.route('**/data/jobs-index.json', route => route.fulfill({
      json: { schemaVersion: 1, checkedAt: new Date().toISOString(), sources, failedBoards: [], postings: [] },
    }));
    for (const failed of [0, 1, 2, 4]) {
      Object.values(sources).forEach((source, i) => { source.available = i >= failed; });
      await page.goto(base + '/jobs');
      await page.locator('.jobs__filters').waitFor();
      assert.match(await page.title(), /^Jobs — /);
      const note = page.locator('.jobs__provenance > [role="status"]');
      assert.equal(await note.count(), failed ? 1 : 0);
      assert.equal(await page.locator('.jobs__notice').count(), failed >= 2 ? 1 : 0);
      const text = failed ? await note.innerText() : '';
      assert.deepEqual(names.filter(name => text.includes(name)), names.slice(0, failed));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    // A total outage can leave the same static file online beyond the retention window.
    await page.unroute('**/data/jobs-index.json');
    const checkedAt = new Date(Date.now() - 8 * 86400000).toISOString();
    await page.route('**/data/jobs-index.json', route => route.fulfill({ json: {
      schemaVersion: 1, checkedAt, failedBoards: [],
      sources: { sample: { name: 'Sample', available: true, lastReadAt: checkedAt, url: 'https://example.org/' } },
      postings: [{ id: 'old', title: 'Old role', employer: 'Example', location: 'Toronto, ON', placeIds: ['toronto'],
        retrievedAt: checkedAt, collections: ['sample'], url: 'https://example.org/old' }],
    } }));
    await page.goto(base + '/jobs');
    await page.getByRole('button', { name: 'Sources and coverage' }).click();
    assert.equal(await page.locator('.jobs__coverage tbody td').first().innerText(), '0');
    assert.equal(await page.locator('.jobs__row').count(), 0);
    assert.match(await page.locator('.jobs__notice').innerText(), /All listings are hidden/);
    console.log('Jobs names unavailable sources and reserves the banner for failures affecting at least half.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
