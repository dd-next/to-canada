// Run against a production preview with Playwright and Chromium.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const places = require('../src/data/municipalities.json');
const { byCsd, cmhc } = require('../src/data/municipal-rents.json');
const base = process.env.NORTHWARD_BROWSER_BASE || 'http://127.0.0.1:4173';
const money = value => '$' + value.toLocaleString('en-CA');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base + '/place/' + places[0].id);
      for (const { id, csduid, name } of places) {
        const row = byCsd[csduid];
        const label = id + ' at ' + width;
        if (id !== places[0].id) {
          // Exercise client-side changes without downloading the whole app on every visit.
          await page.evaluate(url => {
            history.pushState(null, '', url);
            dispatchEvent(new PopStateEvent('popstate'));
          }, base + '/place/' + id);
        }
        await page.getByRole('heading', { name, level: 1, exact: true }).waitFor();
        const section = page.getByRole('region', { name: 'Rent and vacancy' });
        await section.waitFor();
        const text = await section.innerText();
        const housing = page.getByRole('region', { name: 'Household income and housing affordability' });
        assert.match(await housing.locator('.ppanel__text').first().innerText(), /2021 Census/);
        if (row) {
          assert.ok(text.includes(row.centre), label);
          assert.ok(text.includes('Oct 2026'), label);
          assert.ok(text.includes('monthly averages in CAD'), label);
          const sources = await section.locator('a').evaluateAll(links => links.map(a => a.href));
          assert.ok(sources.includes(cmhc.files[row.province].url), label);
          if (row.coverage) assert.ok(text.includes(row.coverage), label);
          const values = [...Object.values(row.stock), ...Object.values(row.asking || {}), ...Object.values(row.turnover2br || {})];
          for (const { value } of values) {
            if (value !== null) assert.ok(text.includes(money(value)), label + ' ' + value);
          }
          if (id === 'nanaimo') {
            const prices = await section.locator('dt').evaluateAll(nodes =>
              Object.fromEntries(nodes.map(node => [node.textContent, node.nextElementSibling.innerText])));
            assert.equal(prices['2-bedroom apartment'], '$2,080');
            assert.equal(prices['2 bedrooms'], '$1,993');
            assert.equal(prices['New tenants'], '$2,265');
            assert.equal(prices['Same tenants'], '$1,907');
          }
          const vacancy = row.vacancy.value;
          if (vacancy !== null) assert.ok(text.includes(vacancy.toFixed(1) + '%'), label);
          else assert.match(text, /suppressed/i, label);
          const flagged = [...values, row.vacancy].filter(cell => ['E', 'd'].includes(cell.quality)).length;
          assert.equal((text.match(/Use with caution/g) || []).length, flagged, label);
          assert.equal(text.includes('Average asking rent · Q2 2026'), Boolean(row.asking), label);
          assert.equal(text.includes('New tenants'), Boolean(row.turnover2br), label);
        } else {
          assert.match(text, /No matching rent or vacancy/, label);
          assert.doesNotMatch(text, /\$|%/, label);
        }
        await page.evaluate(() => document.fonts.ready);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label);
        assert.deepEqual(errors, [], label);
      }
      console.log(width, places.length, 'rental profiles passed');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
