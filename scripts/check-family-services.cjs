const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { places } = require('../src/data/familyServices.json');
const base = process.env.NORTHWARD_BROWSER_BASE || 'http://127.0.0.1:4173';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      for (const [id, record] of Object.entries(places)) {
        await page.goto(base + '/place/' + id);
        const section = page.locator('#family-services');
        await section.waitFor({ timeout: 8000 });
        assert.equal(await section.locator('a[href^="https://"]').count(), 3, id);
        const body = await section.innerText();
        assert.ok(body.includes(record.schools + ' '), id);
        assert.ok(body.includes(record.hospitals[0] || 'No matching hospital'), id);
        assert.ok(body.includes(record.childcare === null ? 'One example only' : record.childcare + ' licensed'), id);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id);
      }
      console.log(width, Object.keys(places).length, 'family profiles passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
