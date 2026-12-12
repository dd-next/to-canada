const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const municipalities = require('../src/data/municipalities.json');
const health = require('../src/data/health-access.json');
const base = process.env.NORTHWARD_BROWSER_BASE || 'http://127.0.0.1:4173';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 390, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      for (const { id, province, name } of municipalities) {
        const url = base + '/place/' + id;
        if (id === municipalities[0].id) {
          assert.equal((await page.goto(url)).status(), 200, id);
        } else {
          await page.evaluate(path => {
            history.pushState(null, '', path);
            dispatchEvent(new PopStateEvent('popstate'));
          }, url);
        }
        await page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
        const section = page.locator('#health');
        await section.waitFor({ timeout: 15000 });
        const body = await section.innerText();
        assert.ok(body.includes(name), id);
        assert.ok(await section.locator('.health-links a[href^="https://"]').count() >= 2, id);
        assert.ok(body.includes('Primary care · 2025'), id);
        const history = section.getByRole('button', { name: 'Historical hospital and provider records' });
        await history.focus();
        await page.keyboard.press('Enter');
        assert.ok((await section.innerText()).includes('2019–2020'), id);
        await page.keyboard.press('Enter');
        const numbers = await page.locator('.psec__num').allTextContents();
        assert.deepEqual(numbers, numbers.map((_, i) => String(i + 1).padStart(2, '0')), id);
        if (['NT', 'NU', 'YT'].includes(province)) {
          assert.match(body, /exclude the territories/, id);
          assert.equal(await section.locator('table').count(), 0, id);
        } else {
          const record = health[province];
          assert.match(body, /provincial figures can differ from local conditions/, id);
          assert.ok(body.includes(record.provider.value.toFixed(1) + '%'), id);
          if (!record.CT && !record.MRI) assert.match(body, /both CT and MRI wait times as unavailable/, id);
          for (const scan of [record.CT, record.MRI]) {
            if (scan) assert.ok(body.includes(scan.median + ' days') && body.includes(scan.p90 + ' days'), id);
          }
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
        assert.deepEqual(errors, [], id);
      }
      console.log(width, municipalities.length, 'municipal health profiles passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
