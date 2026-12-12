// Run against a production preview with Playwright available.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const id of ['toronto', 'vancouver', 'iqaluit', 'red-deer', 'tofino']) {
        await page.goto((process.env.NORTHWARD_BROWSER_BASE || 'http://localhost:4173') + '/place/' + id);
        const button = page.getByRole('button', { name: /Welders and related/ });
        await button.waitFor({ timeout: 8000 });
        await page.evaluate(() => document.fonts.ready);
        const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
        assert(await fits(), id + ' before selection at ' + width);
        await button.focus();
        await button.press('Enter');
        await page.waitForURL(/noc=\d{5}/, { timeout: 5000 });
        await page.waitForLoadState('networkidle');
        assert(await fits(), id + ' after selection at ' + width);
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
