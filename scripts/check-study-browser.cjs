/* Run against a production build with an installed Playwright and Chromium. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const base = (process.env.NORTHWARD_BROWSER_BASE || 'http://127.0.0.1:4173').replace(/\/$/, '');
const output = 'dev/validation/study';
const capture = process.argv.includes('--screenshots');
const routes = [
  ['overview', '/study', 'Study in Canada'],
  ['schools', '/study/schools', 'Designated learning institutions'],
  ['immigration-study', '/immigration/study', 'Study & PGWP'],
  ['map-schools', '/?metric=study_dli_pgwp_count'],
  ['toronto-study', '/place/toronto#study'],
  ['gatineau', '/place/gatineau'],
  ['whitehorse', '/place/whitehorse'],
];

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  if (capture) fs.mkdirSync(output, { recursive: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const requested = [];
    page.on('request', r => requested.push(r.url()));
    async function go(route) {
      const response = await page.goto(base + route);
      assert.equal(response.status(), 200, route);
      await page.locator('main h1').first().waitFor({ state: 'attached' });
      await page.waitForLoadState('networkidle');
    }
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 950 });
      for (const [name, route, heading] of routes) {
        await go(route);
        if (heading) await page.getByRole('heading', { name: heading, exact: true, level: 1 }).waitFor();
        if (route.startsWith('/?metric=')) {
          const current = width === 390 ? page.locator('.xp__filters-current') : page.locator('.map-title__h');
          await current.waitFor();
          assert.match(await current.innerText(), /PGWP/i);
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${route} overflow at ${width}`);
        if (route.startsWith('/place/')) await page.locator('#study').waitFor({ state: 'attached' });
        if (route === '/immigration/study') assert.equal(await page.getByRole('checkbox', { name: /Listed as offering/ }).isChecked(), true);
        if (capture) await page.screenshot({ path: path.join(output, `${name}-${width}.png`) });
        console.log(`${width}px ${route}: HTTP 200, no document overflow`);
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    requested.length = 0;
    await go('/study');
    assert.ok(!requested.some(url => url.includes('/data/study/schools.json')), 'Overview downloaded the school catalogue');
    assert.ok(await page.getByRole('navigation', { name: 'Primary', exact: true }).getByRole('link', { name: 'Study', exact: true }).isVisible());
    await page.getByRole('link', { name: 'Find a school', exact: true }).click();
    const search = page.getByRole('searchbox', { name: 'Search schools' });
    await search.fill('no-such-school-00000');
    await page.getByText('No schools match these filters').waitFor();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByRole('button', { name: 'Next', exact: true }).press('Enter');
    await page.waitForFunction(() => new URLSearchParams(location.search).get('page') === '2');
    assert.equal(await page.locator('.study-results h2').evaluate(el => el === document.activeElement), true);
    await page.getByLabel('Place', { exact: true }).selectOption('ottawa');
    await page.waitForFunction(() => new URLSearchParams(location.search).get('place') === 'ottawa');
    assert.equal(new URL(page.url()).searchParams.has('page'), false);
    const schools = JSON.parse(fs.readFileSync('public/data/study/schools.json', 'utf8')).schools;
    const mixed = schools.find(s => s.pgwpListed && s.campuses.some(c => c.placeId === 'ottawa') &&
      s.campuses.filter(c => c.placeId === 'ottawa').every(c => !c.pgwpListed));
    if (mixed) {
      await search.fill(mixed.dliNumber);
      await page.locator('.study-school').first().waitFor();
      const listingFilter = page.getByRole('checkbox', { name: /Listed as offering/ });
      await listingFilter.click();
      await page.waitForFunction(() => new URLSearchParams(location.search).get('pgwp') === '1');
      await page.getByText('No schools match these filters').waitFor();
      assert.equal(await listingFilter.isChecked(), true);
    }
    for (const [query, campusLabel] of [['Orizon Aviation', 'Orizon Aviation'], ['Collège Laflèche', 'École de Pilotage']]) {
      await go('/study/schools?q=' + encodeURIComponent(query));
      const row = page.locator('article.study-school').first();
      const flight = row.getByRole('link', { name: new RegExp(campusLabel, 'i') });
      assert.match(await flight.getAttribute('href'), /details-flight/);
      const details = row.locator('a[href*="details.html"]');
      assert.notEqual(await details.first().innerText(), await flight.innerText());
    }
    await go('/study/schools');
    await page.getByLabel('Province or territory').selectOption('NU');
    await page.getByText('No schools match these filters').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('province'), 'NU');
    await go('/place/toronto#study');
    const group = page.locator('#study details summary').first();
    await group.press('Enter');
    await page.locator('#study details[open] article').first().waitFor();
    await page.getByRole('link', { name: 'Browse the school directory for Toronto' }).click();
    await page.getByRole('searchbox', { name: 'Search schools' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('place'), 'toronto');
    assert.deepEqual(errors, []);
    console.log('Directory search, campus-specific listing, filter URL, keyboard pagination and city links passed. Clean Chromium console.');
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
