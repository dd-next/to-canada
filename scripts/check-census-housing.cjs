// Run against the production preview with Playwright and Chromium.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.NORTHWARD_BROWSER_BASE || 'http://localhost:4173';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base + '/compare?compare=tofino,pond-inlet,kitchener-waterloo');
      const housing = page.locator('tbody').filter({ hasText: 'municipal shelter costs' });
      await housing.waitFor();
      const rows = housing.locator('tr');
      assert.equal(await rows.count(), 12);
      assert.match(await rows.nth(1).innerText(), /Kitchener/);
      assert.match(await rows.nth(1).innerText(), /Long-form non-response 8.2%/);
      assert.match(await rows.nth(1).innerText(), /High non-response/);
      assert.match(await rows.nth(2).innerText(), /1,220/);
      assert.match(await rows.nth(3).innerText(), /1,820/);
      const burden = page.getByRole('row', { name: /Renters spending 30%\+ on shelter/ });
      assert.match(await burden.getByRole('cell').first().innerText(), /21\.3%/);
      assert.match(await housing.locator('a').first().getAttribute('href'), /2021A00055923025$/);
      await page.evaluate(() => document.fonts.ready);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      console.log(width, 'Census comparison passed');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
