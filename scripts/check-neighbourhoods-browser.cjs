// Run against npm run preview with Playwright and Chromium installed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const base = process.env.NORTHWARD_BROWSER_BASE || 'http://127.0.0.1:4173';
const directory = 'public/data/neighbourhoods';
const cities = fs.readdirSync(directory).filter(file => file.endsWith('.json'))
  .map(file => JSON.parse(fs.readFileSync(directory + '/' + file, 'utf8')));
const route = city => base + '/place/' + city + '/neighbourhoods';

async function checkSource(page) {
  await page.waitForFunction(() => {
    const source = document.getElementById(location.hash.slice(1));
    if (!source?.open) return false;
    const box = source.querySelector('summary').getBoundingClientRect();
    return box.top >= document.querySelector('.topbar').getBoundingClientRect().bottom && box.bottom <= innerHeight;
  });
}

async function checkVancouverMap(page) {
  const city = cities.find(city => city.placeId === 'vancouver');
  const layer = page.getByRole('combobox', { name: /map layer/i });
  await page.goto(route(city.placeId));
  assert.equal(await layer.inputValue(), 'tenantShelter');
  const coverage = await page.locator('.hood-coverage').innerText();
  assert.equal(coverage.match(/local planning areas/g)?.length, 1);
  assert.doesNotMatch(await page.locator('.hood-results').innerText(), /↗/);
  const defaultLabel = await layer.locator('option:checked').innerText();
  assert.match(defaultLabel, /^Median tenant shelter cost \(existing tenants\) · \d{4}$/);

  await layer.selectOption('parkland');
  await page.locator('.hood-map figcaption').filter({ hasText: city.definitions.parkland.label }).waitFor();
  const shares = city.neighbourhoods.map(n => n.metrics.parkland.value).filter(Number.isFinite);
  const expected = Math.min(...shares) + '%–' + Math.max(...shares) + '%';
  const scale = page.locator('.hood-map__scale');
  assert.equal(await scale.innerText(), expected);
  await page.getByRole('searchbox').fill('Downtown');
  await page.waitForURL(url => url.searchParams.get('q') === 'Downtown');
  await page.reload();
  assert.equal(await layer.inputValue(), 'parkland');
  assert.equal(await scale.innerText(), expected, 'search must preserve the citywide scale');
  const link = page.locator('.hood-results a');
  assert.equal(await link.count(), 1);
  await link.click();
  assert.ok((await page.locator('.hood-overview figcaption').innerText()).includes(defaultLabel));
  assert.doesNotMatch(await page.locator('.hood-page').innerText(), /\d{4}-\d{2}-\d{2}/);
}

async function check(page, width) {
  await page.setViewportSize({ width, height: 810 });
  await checkVancouverMap(page);
  const url = route('calgary');
  await page.goto(url + '?q=wood&layer=parks');
  const first = page.getByRole('combobox', { name: 'First area' });
  const second = page.getByRole('combobox', { name: 'Second area' });
  await first.fill('01B');
  await first.press('Enter');
  await second.fill('Woodlands');
  await second.press('Enter');
  const table = page.locator('.hood-compare table');
  await table.waitFor();
  const params = new URL(page.url()).searchParams;
  assert.deepEqual(Object.fromEntries(params), { q: 'wood', layer: 'parks', areaA: '01b', areaB: 'woo' });
  const population = table.locator('tbody tr').filter({ hasText: 'Population in private households' });
  assert.match(await population.locator('td').first().innerText(), /Not available/);
  const link = population.getByRole('link');
  const target = await link.getAttribute('href');
  await link.press('Enter');
  await checkSource(page);
  assert.equal(new URL(page.url()).hash, target);
  await page.reload();
  await checkSource(page);
  await page.getByRole('button', { name: 'Clear 01B' }).click();
  await table.waitFor({ state: 'hidden' });
  await page.goto(url + '/woo');
  await page.getByRole('link', { name: 'Compare areas' }).click();
  assert.equal(await first.inputValue(), 'Woodlands');

  await page.goto(route('toronto') + '/95');
  assert.doesNotMatch(await page.locator('.hood-description').innerText(), /\d{4}-\d{2}-\d{2}/);
  for (const selector of ['.hood-metric a', '.hood-description__citations a', '.hood-page li small a[href^="#source-"]']) {
    const citation = page.locator(selector).first();
    const fragment = await citation.getAttribute('href');
    const source = page.locator(fragment);
    await citation.click();
    await checkSource(page);
    assert.equal(new URL(page.url()).hash, fragment);
    // A second activation after manual collapse must work even when the hash is unchanged.
    await source.locator('summary').click();
    assert.equal(await source.getAttribute('open'), null);
    await citation.press('Enter');
    await checkSource(page);
  }

  for (const city of cities) {
    const [a, b] = [...city.neighbourhoods].sort((a, b) => b.name.length - a.name.length);
    await page.goto(route(city.placeId) + '?' + new URLSearchParams({ areaA: a.id, areaB: b.id }));
    await table.waitFor();
    const expected = ['tenantShelter', 'renters', 'livingAlone'].find(key => city.neighbourhoods.some(n => n.metrics[key]?.value != null));
    if (expected) assert.equal(await page.getByRole('combobox', { name: /map layer/i }).inputValue(), expected, city.placeId);
    assert.doesNotMatch(await page.locator('.hood-page').innerText(), /\d{4}-\d{2}-\d{2}/, city.placeId);
    assert.equal(await table.locator('tbody tr').count(), Object.keys(city.definitions).length);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), city.placeId);
  }
  console.log('Verified map layers, comparison and source navigation across ' + cities.length + ' cities at ' + width + 'px.');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const width of [1366, 375]) await check(page, width);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
