const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.NORTHWARD_BROWSER_BASE || 'http://127.0.0.1:4173';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(6000);
      for (const [path, pattern] of [
        ['/place/tofino', /2,516/],
        ['/?metric=municipal_population&prov=BC&place=tofino', /Tofino/],
        ['/compare?compare=tofino,red-deer,toronto', /100,844/],
        ['/budget?place=tofino', /Tofino/],
        ['/jobs/occupation/31301?place=tofino', /Tofino/],
      ]) {
        const res = await page.goto(base + path);
        assert.equal(res.status(), 200);
        await page.waitForLoadState('networkidle');
        await page.waitForFunction(source => new RegExp(source).test(document.body.innerText), pattern.source, { timeout: 20000 });
        assert.deepEqual(errors, []);
        const body = await page.locator('body').innerText();
        assert.match(body, pattern, path + ' ' + body.slice(0, 400));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, path);
        if (path.startsWith('/compare')) assert.match(body, /2,794,356/);
        if (path.startsWith('/?') && width > 1000) {
          const search = page.getByRole('combobox', { name: 'Find a city' });
          await search.fill('Banff');
          await search.press('ArrowDown');
          await search.press('Enter');
          await page.waitForURL(/place=banff/);
        }
        console.log(width, path, 'OK');
      }
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
