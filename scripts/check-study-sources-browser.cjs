const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = path => JSON.parse(fs.readFileSync(path, 'utf8'));
const day = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const sourceDate = iso => day.format(new Date(iso.slice(0, 10) + 'T00:00:00Z'));

async function checkRegistryLanding(page, id) {
  await page.waitForFunction(id => {
    const link = document.getElementById(id)?.querySelector('h4 a');
    const box = link?.getClientRects()[0];
    if (!box || box.top < 0 || box.bottom > window.innerHeight) return false;
    return link.contains(document.elementFromPoint(box.left + 4, box.top + box.height / 2));
  }, id);
}

module.exports = async function checkStudySources(page, go) {
  const records = read('data/processed/study/sources.json');
  // The registry displays the most recent retrieval of a shared census table.
  const geography = new Map(read('data/processed/geo/sources.json').map(r => [r.id, r]));
  const checks = new Map(read('public/data/freshness-checks.json').map(s => [s.sourceId, s]));
  const observations = read('public/data/observations.json');
  const funds = read('public/data/study/student-budget.json').sources.quebec;
  const sourceStatus = { ok: 'Source read', partial: 'Partial download', failed: 'Download failed', stale_snapshot: 'Older snapshot' };
  for (const [width, height] of [[1440, 950], [390, 844], [320, 640]]) {
    await page.setViewportSize({ width, height });
    await go('/sources');
    const registry = page.getByRole('region', { name: 'Source registry' });
    const publisher = page.locator('.source-checks details');
    if (!await publisher.evaluate(el => el.open)) await publisher.locator('summary').press('Enter');
    for (const source of records) {
      const article = registry.locator('article[id="' + source.id + '"]');
      const link = article.getByRole('heading', { level: 4, name: source.title, exact: true }).getByRole('link');
      assert.equal(await link.getAttribute('href'), source.url, source.id);
      assert.equal(await article.locator('.badge').textContent(), sourceStatus[source.status || 'ok']);
      const date = article.locator('dt').filter({ hasText: /^Retrieved$/ }).locator('..').locator('dd');
      const latest = [source.retrievedAt, geography.get(source.id)?.retrievedAt].filter(Boolean).sort().at(-1);
      assert.equal(await date.textContent(), sourceDate(latest), source.id);
      const check = publisher.locator('a[href="#' + source.id + '"]').locator('..');
      assert.ok((await check.innerText()).includes(checks.get(source.id).note));
      if (source.id.startsWith('statcan-37-10-')) {
        const period = article.locator('dt').filter({ hasText: /^Reference period$/ }).locator('..').locator('dd');
        assert.equal(await period.textContent(), source.referencePeriod, 'Lost tuition range or earnings cohort');
      }
    }
    const families = page.getByRole('table', { name: 'Data freshness by family' });
    for (const id of ['ircc-dli', 'ircc-pgwp-fields']) {
      const row = families.locator('a[href="#' + id + '"]').locator('../..');
      assert.equal(await row.getByRole('cell').nth(1).innerText(), sourceDate(records.find(s => s.id === id).releaseDate));
    }
    const id = 'ircc-study-quebec-referral';
    await publisher.locator('a[href="#' + id + '"]').press('Enter');
    await checkRegistryLanding(page, id);
    const direct = await page.context().browser().newPage({ viewport: page.viewportSize() });
    try {
      await direct.goto(page.url());
      await direct.waitForLoadState('networkidle');
      await checkRegistryLanding(direct, id);
    } finally { await direct.close(); }
    const quebec = registry.locator('#' + id);
    await quebec.getByRole('button', { name: 'What we did with it' }).press('Enter');
    await quebec.getByRole('listitem').filter({ hasText: /MIFI page returned HTTP 405/ }).waitFor();
    const referral = quebec.getByRole('link', { name: /MIFI|Quebec financial requirements/i }).filter({ hasNotText: /IRCC referral/i });
    assert.equal(await referral.getAttribute('href'), funds.url);
    assert.equal(await quebec.locator('h4 a').getAttribute('href'), funds.referralUrl);
    await referral.focus();
    assert.equal(await referral.evaluate(link => document.activeElement === link), true);
    const matrix = page.getByRole('region', { name: 'Coverage by place and domain' }).getByRole('table');
    const names = await matrix.getByRole('columnheader').allTextContents();
    const study = names.findIndex(name => name.startsWith('Study'));
    const cost = names.findIndex(name => name.startsWith('Cost'));
    assert.ok(study > 0 && cost > 0);
    const gatineau = matrix.getByRole('row').filter({ has: page.getByRole('rowheader', { name: /^Gatineau/ }) });
    assert.match(await gatineau.getByRole('cell').nth(cost - 1).innerText(), /^Context/, 'Shared MBM region counted as local');
    for (const place of ['Toronto', 'Winnipeg']) {
      const cell = matrix.getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp('^' + place) }) }).getByRole('cell').nth(study - 1);
      const limited = observations.filter(o => o.placeId === place.toLowerCase() && o.metricId.startsWith('study_') && o.value !== null && o.flags?.includes('partial_coverage')).length;
      const label = await cell.innerText();
      if (limited) assert.ok(label.startsWith('Partial') && label.includes(limited + ' with limited coverage'), label);
      else assert.ok(label.startsWith('Full'), label);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    console.log(width + 'px Sources registry verified ' + records.length + ' Study records, full periods, publisher checks, Quebec referral and city coverage');
  }
};
