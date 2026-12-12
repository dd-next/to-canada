// Run against a production preview with Playwright available.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const corePlaces = new Set(require('../public/data/places.json').map(place => place.id));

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
        if (width >= 390) {
          if (corePlaces.has(id)) await page.locator('#climate svg .ct-axis-title').first().waitFor();
          const clipped = await page.locator('.chart__body svg text').evaluateAll(labels =>
            labels.filter(label => {
              const bounds = label.getBoundingClientRect();
              const svg = label.ownerSVGElement.getBoundingClientRect();
              return bounds.width && (bounds.left < svg.left || bounds.right > svg.right ||
                bounds.top < svg.top || bounds.bottom > svg.bottom);
            }).map(label => label.textContent));
          assert.deepEqual(clipped, [], id + ' chart labels at ' + width);
          if (id === 'toronto') {
            const note = await page.locator('#housing .chart__missing').first().innerText();
            for (const gap of ['Room (CMHC', 'Room (Paid', 'Studio (Paid', '3+ bed (Paid']) assert(note.includes(gap), gap);
            assert.equal(await page.locator('#cost svg').getByText('Communication services', { exact: true }).count(), 1);
            for (const section of ['neighbourhoods', 'cost', 'neighbourhoods']) {
              await page.locator('#' + section).evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
              await page.locator('.pnav a[href="#' + section + '"][aria-current="true"]').waitFor({ timeout: 3000 });
            }
          }
        }
        await button.focus();
        await button.press('Enter');
        await page.waitForURL(/noc=\d{5}/, { timeout: 5000 });
        await page.waitForLoadState('networkidle');
        assert(await fits(), id + ' after selection at ' + width);
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
