/* Run against a production build with Playwright and Chromium. Use --pages-only for the Study pages. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const base = (process.env.NORTHWARD_BROWSER_BASE || 'http://127.0.0.1:4173').replace(/\/$/, '');
const output = 'dev/validation/study';
const capture = process.argv.includes('--screenshots');
const pagesOnly = process.argv.includes('--pages-only');
const routes = [
  ['overview', '/study', 'Study in Canada'],
  ['schools', '/study/schools', 'Designated learning institutions'],
  ['fields', '/study/fields', 'Fields of study for a PGWP'],
  ['students', '/study/students', 'International students by place'],
  ['costs', '/study/costs', 'Tuition and graduate earnings'],
  ['student-budget', '/budget?place=halifax&student=1', 'Arrival budget'],
  ['compare', '/compare?compare=toronto,halifax,winnipeg', 'Side by side'],
  ['registered-nurses', '/jobs/occupation/31301', 'Registered nurses and registered psychiatric nurses'],
  ['immigration-study', '/immigration/study', 'Study & PGWP'],
  ['map-schools', '/?metric=study_dli_pgwp_count'],
  ['map-permits', '/?metric=study_permits_per_1000'],
  ['toronto-study', '/place/toronto#study'],
  ['gatineau', '/place/gatineau'],
  ['whitehorse', '/place/whitehorse'],
];

async function checkCityStudyLoading(browser, width) {
  const viewport = { width, height: width === 390 ? 844 : 950 };
  for (const [route, city] of [['/place/gatineau', 'Gatineau'], ['/place/toronto#study', 'Toronto']]) {
    const page = await browser.newPage({ viewport });
    const downloads = [];
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('request', request => {
      const file = new URL(request.url()).pathname.match(/\/data\/study\/(schools|permits)\.json$/);
      if (file) downloads.push(file[1]);
    });
    try {
      await page.goto(base + route);
      await page.getByRole('heading', { name: city, exact: true, level: 1 }).waitFor();
      const section = page.locator('#study');
      await section.waitFor({ state: 'attached' });
      await page.waitForLoadState('networkidle');
      if (city === 'Gatineau') {
        assert.ok((await section.boundingBox()).y > viewport.height);
        assert.deepEqual(downloads, [], 'A cold city visit downloaded below-fold Study details');
        await section.scrollIntoViewIfNeeded();
      }
      await section.getByRole('heading', { name: 'Study permits in ' + city, exact: true }).waitFor();
      await section.locator('details.study-group').first().waitFor();
      assert.deepEqual(downloads.sort(), ['permits', 'schools']);
      if (city === 'Toronto') {
        const { y } = await section.boundingBox();
        assert.ok(y >= 0 && y < viewport.height / 2, 'Direct #study missed the city section');
      }
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  console.log(width + 'px cold city defers school and permit files; scrolling and direct #study load both');
}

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
    const flows = JSON.parse(fs.readFileSync('public/data/study/permits.json', 'utf8'));
    Object.assign(flows.byPlace, flows.municipal.byPlace);
    const partialPlaces = Object.values(flows.byPlace).filter(p => p.wideRange && p.per1000.low !== null).length;
    const unavailablePlaces = Object.values(flows.byPlace).filter(p => p.per1000.low === null).length;
    const populationYears = [...new Set(Object.values(flows.byPlace).map(p => p.population?.period).filter(Boolean))];
    const permitSources = JSON.parse(fs.readFileSync('public/data/sources.json', 'utf8'))
      .filter(s => [flows.sourceId, flows.byProvince.ON.sourceId].includes(s.id));
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 950 });
      for (const [name, route, heading] of routes) {
        if (pagesOnly && !route.startsWith('/study')) continue;
        await go(route);
        if (heading) await page.getByRole('heading', { name: heading, exact: true, level: 1 }).waitFor();
        if (route.startsWith('/study')) {
          const nav = await page.locator('.hub-nav ul').boundingBox();
          const title = await page.locator('main h1').boundingBox();
          assert.ok(Math.abs(nav.x - title.x) < 1, 'Study navigation must align with the page heading');
        }
        if (name === 'schools' || name === 'immigration-study') {
          const guidance = page.getByText(/A DLI listing cannot guarantee a PGWP/);
          assert.equal(await guidance.count(), 1);
          assert.equal(await guidance.getByRole('link').count(), 3);
          assert.equal(await page.locator('.study-school .study-links').count(), 0);
        }
        if (route.startsWith('/?metric=')) {
          const current = width === 390 ? page.locator('.xp__filters-current') : page.locator('.map-title__h');
          await current.waitFor();
          assert.match(await current.innerText(), name === 'map-schools' ? /PGWP/i : /permit/i);
          if (name === 'map-permits') {
            const partial = page.locator('.map-marker:not(.is-missing) .map-marker__dot[data-partial="true"]');
            const hollow = page.locator('.map-marker.is-missing .map-marker__dot');
            assert.equal(await partial.count(), partialPlaces);
            assert.equal(await hollow.count(), unavailablePlaces);
            assert.ok(await partial.evaluateAll(nodes => nodes.every(n => n.style.fill && n.style.strokeDasharray)));
            const legend = page.getByRole('region', { name: 'Map legend' });
            const partialKey = legend.locator('[data-marker-key="partial"]');
            const hollowKey = legend.locator('[data-marker-key="hollow"]');
            assert.ok(await partialKey.isVisible() && await hollowKey.isVisible());
            assert.equal(await partialKey.locator('.legend__count').innerText(), '(' + partialPlaces + ')');
            assert.equal((await hollowKey.locator('.legend__count').innerText()).trim(), '(' + unavailablePlaces + ')');
            const partialStyle = await partialKey.locator('.legend__partial').evaluate(el => [
              getComputedStyle(el).backgroundColor, getComputedStyle(el).borderTopStyle]);
            const hollowColor = await hollowKey.locator('.legend__missing').evaluate(el => getComputedStyle(el).backgroundColor);
            assert.notEqual(partialStyle[0], hollowColor);
            assert.equal(partialStyle[1], 'dashed');
            const measurement = await legend.locator('.legend__measurement').innerText();
            assert.ok(measurement.includes(flows.directoryDate) && measurement.includes('all years'));
            for (const year of populationYears) assert.ok(measurement.includes(year));
          }
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${route} overflow at ${width}`);
        if (route.startsWith('/place/')) await page.locator('#study').waitFor({ state: 'attached' });
        if (route === '/immigration/study') assert.equal(await page.getByRole('checkbox', { name: /Listed as offering/ }).isChecked(), true);
        if (capture) await page.screenshot({ path: path.join(output, `${name}-${width}.png`) });
        console.log(`${width}px ${route}: HTTP 200, no document overflow`);
      }
    }
    await page.setViewportSize({ width: 500, height: 844 });
    await go('/study/costs');
    const tabs = page.getByRole('navigation', { name: 'Study sections' }).locator('ul');
    assert.ok(await tabs.evaluate(list => {
      const active = list.querySelector('[aria-current="page"]').getBoundingClientRect();
      const bounds = list.getBoundingClientRect();
      return list.scrollLeft > 0 && active.left >= bounds.left - 1 && active.right <= bounds.right + 1;
    }));
    assert.equal(await tabs.evaluate(list => getComputedStyle(list).maskImage), 'none');
    assert.equal(await tabs.evaluate(list => getComputedStyle(list).scrollbarWidth), 'none');
    await tabs.evaluate(list => { list.scrollLeft = 0; });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.hub-nav ul')).maskImage.includes('linear-gradient'));
    assert.equal(await tabs.evaluate(list => list.scrollLeft), 0);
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
    const excluded = schools.find(s => s.pgwpPrograms.some(p => p.url?.endsWith('/quebec-details-ineligible-2023.html')));
    assert.equal(excluded.pgwpListed, false);
    await go('/study/schools?q=' + excluded.dliNumber);
    const card = page.locator('.study-school');
    const notice = card.getByRole('link', { name: 'No PGWP-eligible programs since Sept 1, 2023 (IRCC)', exact: true });
    assert.match(await notice.getAttribute('href'), /\/quebec-details-ineligible-2023\.html$/);
    assert.doesNotMatch(await card.innerText(), /Details/);
    await page.getByRole('checkbox', { name: /Listed as offering/ }).check();
    await page.getByText('No schools match these filters').waitFor();
    for (const [query, campusLabel] of [['Orizon Aviation', 'Orizon Aviation'], ['Collège Laflèche', 'École de Pilotage']]) {
      await go('/study/schools?q=' + encodeURIComponent(query));
      const row = page.locator('article.study-school').first();
      const flight = row.getByRole('link', { name: new RegExp(campusLabel, 'i') });
      assert.match(await flight.getAttribute('href'), /details-flight/);
      const details = row.locator('a[href*="details.html"]');
      assert.notEqual(await details.first().innerText(), await flight.innerText());
    }
    await go('/study/schools');
    assert.ok(await page.locator('.study-school').count() > 1);
    assert.equal(await page.getByText(/A DLI listing cannot guarantee a PGWP/).count(), 1);
    assert.equal(await page.locator('.study-school').getByText(/A DLI listing cannot guarantee a PGWP/).count(), 0);
    await page.getByLabel('Province or territory').selectOption('NU');
    await page.getByText('No schools match these filters').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('province'), 'NU');
    await go('/place/toronto#study');
    const group = page.locator('#study .study-group').filter({ hasNot: page.locator('.study-campus-flows') })
      .locator('summary').filter({ hasNotText: 'Schools with campuses in several areas' }).first();
    await group.press('Enter');
    await page.locator('#study details[open] article').first().waitFor();
    await page.getByRole('link', { name: 'Browse the school directory for Toronto' }).click();
    await page.getByRole('searchbox', { name: 'Search schools' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('place'), 'toronto');
    requested.length = 0;
    await go('/study/fields');
    assert.ok(!requested.some(url => url.includes('/data/study/occupation-fields.json')), 'No NOC selected but the Census bundle was requested');
    const fieldSearch = page.getByRole('searchbox', { name: 'Search fields' });
    await fieldSearch.fill('13.1202');
    await page.getByRole('heading', { name: '1 distinct code · 1 row' }).waitFor();
    await page.locator('.study-field-table time[datetime="2025-06-25"]').first().waitFor();
    const fieldTable = page.locator('.study-field-table');
    const headers = ['Study permit application', 'PGWP application'];
    assert.deepEqual((await fieldTable.locator('thead th').allTextContents()).slice(-2), headers);
    assert.deepEqual(await fieldTable.locator('tbody td').evaluateAll(cells => cells.slice(-2).map(c => c.dataset.label)), headers);
    assert.match(await page.locator('#field-dates').innerText(), /PGWP field of study requirement/);
    await fieldSearch.fill('019999');
    await page.getByRole('heading', { name: '1 distinct code · 2 rows' }).waitFor();
    await fieldSearch.fill('unmatched-field-000');
    await page.getByText('No fields match these filters').waitFor();
    await page.getByRole('button', { name: 'Clear field filters' }).click();
    const finder = page.getByRole('combobox', { name: 'Find an occupation' });
    await finder.fill('31301');
    await finder.press('Enter');
    await page.waitForFunction(() => new URLSearchParams(location.search).get('noc') === '31301');
    await page.locator('.study-credential').first().waitFor();
    await page.getByText(/87,020 people/).first().waitFor();
    const list = page.locator('.study-credential').first().locator('.study-series details').first();
    assert.match(await list.locator('summary').innerText(), /186 six-digit IRCC codes.*across credential levels/);
    await list.locator('summary').press('Enter');
    await list.getByRole('link').first().waitFor();
    await list.getByText(/Ask the school to confirm the credential and six-digit CIP code/).waitFor();
    await go('/study/fields?noc=33102');
    await page.getByText(/85,890 people/).first().waitFor();
    await go('/study/fields?noc=00011');
    await page.getByText(/together in Census group 00018/).waitFor();
    await go('/jobs/occupation/31301#study-routes');
    await page.getByRole('link', { name: 'Explore fields for NOC 31301' }).click();
    await page.getByRole('heading', { name: 'Fields of study for a PGWP' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('noc'), '31301');
    const failedDirectory = await browser.newPage();
    try {
      await failedDirectory.route('**/data/study/pgwp-fields.json', route => route.fulfill({ status: 503, body: 'Temporarily unavailable' }));
      await failedDirectory.goto(base + '/study/fields?noc=31301');
      await failedDirectory.getByText('IRCC field list could not be loaded').waitFor();
      const official = failedDirectory.locator('a[href*="/after-graduation/eligibility/field-of-study.html"]');
      await official.first().waitFor();
      await failedDirectory.getByText(/87,020 people/).first().waitFor();
    } finally { await failedDirectory.close(); }

    const slowDirectory = await browser.newPage();
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    try {
      await slowDirectory.route('**/data/study/pgwp-fields.json', async route => { await pending; await route.continue(); });
      await slowDirectory.goto(base + '/study/fields?noc=31301', { waitUntil: 'domcontentloaded' });
      await slowDirectory.getByText(/87,020 people/).first().waitFor();
      await slowDirectory.getByText('Loading IRCC codes for these fields…').waitFor();
      assert.equal(await slowDirectory.getByText(/IRCC field list is unavailable/).count(), 0);
      release();
      await slowDirectory.getByRole('heading', { name: '1,096 distinct codes · 1,107 rows' }).waitFor();
    } finally { release(); await slowDirectory.close(); }

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 950 });
      await go('/study/students?place=toronto');
      const prior = flows.byPlace.toronto.rolling12.at(-13);
      const previousNote = await page.getByText(/Previous 12 months/).innerText();
      const exclusive = flows.coverage.locationVolumes.exclusiveToOnePlace;
      const locationNote = await page.getByText(/All campuses in one covered place ·/).innerText();
      for (const key of ['low', 'high']) {
        assert.ok(previousNote.includes(prior[key].toLocaleString('en-CA')));
        assert.ok(locationNote.includes(exclusive[key].toLocaleString('en-CA')));
      }
      const rankingNote = await page.locator('#permit-ranking .study-note').innerText();
      assert.match(rankingNote, /midpoint/);
      assert.ok(rankingNote.includes(flows.directoryDate) && rankingNote.includes('all years'));
      for (const year of populationYears) assert.ok(rankingNote.includes(year));
      const sourceLines = (await page.locator('.study-permits .source-note__line').allTextContents()).join(' ');
      assert.equal(permitSources.length, 2);
      for (const source of permitSources) {
        assert.ok(sourceLines.includes(source.title));
        assert.ok(!sourceLines.includes(source.tableId));
      }
      await page.getByLabel('Time series').selectOption('monthly');
      await page.getByRole('heading', { name: 'Monthly study permit flows' }).waitFor();
      assert.equal(await page.locator('.ct-event').count(), flows.annotations.length);
      assert.ok(await page.locator('.chart__event-links a').evaluateAll(links => links.every(a => a.href.startsWith('https://www.canada.ca/'))));
      await page.locator('.study-permits .chart').getByRole('button', { name: 'View data', exact: true }).press('Enter');
      await page.locator('.study-permits .chart__table .chart__notes').filter({ hasText: flows.directoryDate }).waitFor();
      const downloading = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download chart data (CSV)' }).click();
      const download = await downloading;
      assert.equal(download.suggestedFilename(), 'toronto-study-permits-monthly.csv');
      const csv = fs.readFileSync(await download.path(), 'utf8');
      assert.ok(csv.includes(flows.directoryDate) && csv.includes('2016-01') && csv.includes(flows.latestMonth));
      assert.ok(csv.includes('suppressed_cells') && csv.includes('www.ircc.canada.ca') && csv.includes(flows.annotations[0].url));
      const tables = await page.locator('.study-rank-table').evaluateAll(tables => tables.map(table =>
        [...table.tBodies[0].rows].map(row => ({
          id: row.querySelector('a').pathname.split('/').pop(), rank: Number(row.cells[0].textContent),
          rate: row.cells[2].textContent, badge: row.querySelector('.badge')?.textContent,
        }))));
      const bounded = Object.entries(flows.byPlace).filter(([, { per1000 }]) => per1000.low !== null && per1000.high !== null);
      assert.deepEqual(tables.flat().map(r => r.id).sort(), bounded.map(([id]) => id).sort());
      assert.equal(tables.length, 4);
      for (const rows of tables) {
        let previous = Infinity;
        for (const [index, row] of rows.entries()) {
          const { per1000: { low, high }, wideRange } = flows.byPlace[row.id];
          const midpoint = (low + high) / 2;
          assert.ok(midpoint <= previous, row.id);
          previous = midpoint;
          assert.equal(row.rank, index + 1);
          assert.ok(row.rate.includes(low.toFixed(2)) && row.rate.includes(high.toFixed(2)), row.id);
          assert.equal(row.badge, wideRange ? 'wide range' : undefined);
        }
      }
      if (width === 390) {
        await go('/study/students?place=brandon&permitSeries=monthly');
        const chart = page.locator('.study-permits .chart');
        await chart.getByRole('button', { name: 'View data', exact: true }).click();
        const viewport = chart.locator('.chart-table__scroll');
        await viewport.waitFor({ state: 'visible' });
        const sizes = await viewport.evaluate(el => {
          el.scrollLeft = el.scrollWidth;
          return { document: document.documentElement.scrollWidth, viewport: innerWidth, content: el.scrollWidth,
            container: el.clientWidth, at: el.scrollLeft };
        });
        assert.equal(sizes.document, sizes.viewport, 'Expanded chart table widens the Brandon page');
        assert.ok(sizes.content > sizes.container, 'Expected horizontal scrolling inside the mobile table');
        assert.ok(Math.abs(sizes.at - (sizes.content - sizes.container)) <= 1, 'Cannot reach the rightmost table column');
      }
      for (const series of ['monthly', 'province']) {
        await go('/study/students?place=whitehorse&permitSeries=' + series);
        const chart = page.locator('.study-permits .chart');
        await chart.getByRole('button', { name: 'View data', exact: true }).click();
        const january = chart.locator('.chart__table tbody tr').filter({ has: page.getByRole('rowheader', { name: /^Jan(?:uary)? 2016$/ }) });
        const cells = await january.getByRole('cell').allTextContents();
        assert.deepEqual(cells.slice(0, 2), ['0', '5']);
        for (const note of ['Use with caution', 'suppressed source count', 'Preliminary', 'Rounded by the source']) {
          assert.ok(cells[2].includes(note), series + ' table omits ' + note);
        }
        const event = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Download chart data (CSV)' }).click();
        const saved = await event;
        const lines = fs.readFileSync(await saved.path(), 'utf8').split(/\r?\n/);
        assert.ok(lines[0].includes('quality_flags'));
        const januaryCsv = lines.find(row => row.startsWith('"2016-01"'));
        for (const flag of ['rounded', 'preliminary', 'suppressed', 'use_with_caution']) assert.ok(januaryCsv.includes(flag));
      }
      await page.getByLabel('Time series').selectOption('province');
      await page.getByRole('heading', { name: 'Territorial monthly permit holders' }).waitFor();
      await page.getByLabel('Choose a place').selectOption('iqaluit');
      await page.getByText('No school in the permit workbook could be assigned to this place. Its permit count and rate are unavailable.', { exact: true }).waitFor();
      await page.getByText(/The chart below covers Nunavut by intended destination/).waitFor();
      await go('/insights/international-students');
      assert.equal(await page.locator('main h1').first().innerText(),
        JSON.parse(fs.readFileSync('public/data/insights/international-students.json', 'utf8')).title);
    }
    await require('./check-study-costs-browser.cjs')(browser, base, JSON.parse(fs.readFileSync('public/data/study/student-budget.json', 'utf8')), pagesOnly);
    if (pagesOnly) {
      assert.deepEqual(errors, []);
      console.log('Study tab bar, school listings, fields, permit rankings, sources and costs passed.');
      return;
    }
    await require('./check-study-sources-browser.cjs')(page, go);
    for (const width of [1440, 390]) await checkCityStudyLoading(browser, width);
    const retained = await browser.newPage();
    try {
      const sources = new Map(JSON.parse(fs.readFileSync('public/data/sources.json', 'utf8')).map(s => [s.id, s]));
      const seneca = sources.get('study-seneca-governance');
      const guide = sources.get('statcan-tlac-guide');
      const surveyUrl = 'https://www23.statcan.gc.ca/imdb/p2SV.pl?Function=getSurvey&SDDS=3123';
      const reason = 'Official source unavailable (HTTP 503).';
      await retained.route('**/data/refresh-status.json', route => route.fulfill({
        json: { status: 'error', finishedAt: '2026-12-10T12:00:00Z', domains: ['study'],
          errors: [{ step: 'study', sourceFailures: [
            { sourceId: seneca.id, reason, url: 'https://example.invalid/unverified' },
            { sourceId: guide.id, reason, url: surveyUrl },
          ] }, { step: 'publish', error: 'Publication unavailable' }] },
      }));
      for (const width of [1440, 390]) {
        await retained.setViewportSize({ width, height: width === 390 ? 844 : 950 });
        await retained.goto(base + '/sources');
        const status = retained.getByRole('status').filter({ hasText: 'previous validated snapshot is retained' });
        const senecaLink = status.getByRole('link', { name: `${seneca.publisher} (${seneca.id})`, exact: true });
        const surveyLink = status.getByRole('link', { name: `${guide.publisher} (${guide.id})`, exact: true });
        assert.equal(await senecaLink.getAttribute('href'), seneca.url);
        assert.equal(await surveyLink.getAttribute('href'), surveyUrl);
        assert.equal(await retained.locator('#statcan-tlac-guide h4 a').getAttribute('href'), guide.url);
        assert.notEqual(guide.url, surveyUrl);
        await surveyLink.focus();
        assert.ok(await surveyLink.evaluate(link => link === document.activeElement));
        assert.ok((await status.innerText()).includes('HTTP 503') && (await status.innerText()).includes('Publication unavailable'));
      }
    } finally { await retained.close(); }
    assert.deepEqual(errors, []);
    console.log('School filters and campus links, field searches and date windows, Census source values, keyboard NOC selection and occupation deep links passed. Clean Chromium console.');
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
