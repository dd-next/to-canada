const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { files } = require('../public/data/manifest.json');
const base = process.env.NORTHWARD_BROWSER_BASE || 'http://127.0.0.1:4173';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => {
        if (['warning', 'error'].includes(m.type())) errors.push(m.text());
      });
      page.on('request', request => {
        const series = new URL(request.url()).pathname.match(/\/data\/(series\/[^/]+\.json)$/);
        if (series && !files[series[1]]) errors.push(request.url());
      });
      let coreSections;
      page.setDefaultTimeout(6000);
      if (width > 1000) {
        await page.goto(base + '/');
        const intro = page.locator('.xp__kicker');
        const counts = page.locator('.results__count');
        assert.match(await intro.innerText(), /Municipal population .*143 of 143 places/);
        assert.match(await counts.innerText(), /143 places · 143 comparable/);
        await page.locator('.cat-grid__name').filter({ hasText: 'Housing' }).click();
        const tiles = page.locator('.layer-tile');
        assert.equal(await tiles.first().locator('.layer-tile__label').innerText(), 'Asking rent');
        assert.match(await tiles.filter({ hasText: 'CMHC avg rent' }).getAttribute('title'), /1-bedroom/);
        assert.match(await intro.innerText(), /Asking rent .*24 of 143 places/);
        assert.match(await counts.innerText(), /24 comparable · 12 context only · 107 missing/);
        assert.match(await page.locator('.result__rank').first().getAttribute('title'), /of 24$/);
      }
      for (const [path, pattern] of [
        ['/place/toronto', /Toronto CMA/],
        ['/place/red-deer', /100,844/],
        ['/place/tofino', /2,516/],
        ['/place/pond-inlet', /Pond Inlet/],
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
        if (path.startsWith('/place/')) {
          const sections = await page.locator('.place__body > .psec').evaluateAll(nodes => nodes.map(node => node.id));
          if (path === '/place/toronto') coreSections = sections;
          assert.deepEqual(sections, coreSections, path);
          assert.deepEqual(await page.locator('.pnav a').evaluateAll(links => links.map(a => a.hash.slice(1))), sections, path);
          assert.deepEqual(await page.locator('.psec__num').allTextContents(), sections.map((_, i) => String(i + 1).padStart(2, '0')));
          assert.equal(await page.locator('#facts .pfacts > li').count(), 6);
          assert.equal(await page.locator('#neighbourhoods .missing').count(), path === '/place/toronto' ? 0 : 1);
          assert.equal(await page.locator('[id]').evaluateAll(nodes => nodes.every(node => document.getElementById(node.id) === node)), true, path);
        }
        if (path === '/place/red-deer') {
          await page.locator('.pnav a[href="#housing"]').press('Enter');
          await page.waitForURL('**/place/red-deer#housing');
          assert.match(await page.locator('#housing #rents').innerText(), /Red Deer CMA/);
          assert.match(await page.locator('#climate #environment').innerText(), /Seasonal temperatures/);
          assert.match(await page.locator('#health #family-services').innerText(), /Child care/);
          assert.match(await page.locator('#health #connectivity').innerText(), /Home internet/);
          const transit = page.locator('#tradeoffs .trade').filter({ hasText: 'Municipal transit use' });
          assert.equal(await transit.locator('.trade__rank').count(), 1);
          assert.match(await page.locator('#people').innerText(), /Municipal transit use/);
          assert.doesNotMatch(await page.locator('#people').innerText(), /Health region/);
          assert.equal(await page.locator('#immigration .missing').count(), 1);
        }
        if (path === '/place/tofino') assert.equal(await page.locator('#health #car-free').count(), 1);
        if (path === '/place/pond-inlet') assert.equal(await page.locator('#climate .missing').count(), 1);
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
