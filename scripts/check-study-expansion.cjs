/* Run against a production preview with Playwright and Chromium installed. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const permits = require('../public/data/study/permits.json');
const flows = { ...permits.byPlace, ...permits.municipal.byPlace };
const chartLine = '.study-permits .chart__svg path[stroke][d*="L"]';
const base = (process.env.NORTHWARD_BROWSER_BASE || 'http://127.0.0.1:4173').replace(/\/$/, '');
const prefix = new URL(base).pathname.replace(/\/$/, '');
const internalLink = path => 'a[href="' + prefix + path + '"]';

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const width of [320, 390, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 890 } });
      page.setDefaultTimeout(10000);
      const failures = [];
      page.on('pageerror', error => failures.push(error.message));
      page.on('console', m => { if (m.type() === 'error') failures.push(m.text()); });
      page.on('response', r => { if (r.status() >= 400) failures.push(r.url()); });
      async function check() {
        await page.evaluate(() => document.fonts.ready);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 1, width + 'px overflow of ' + overflow + ' on ' + page.url());
        assert.deepEqual(failures, []);
      }
      async function navigate(path, selector) {
        await page.goto(base + path);
        await page.locator(selector).first().waitFor({ state: 'attached' });
        await check();
      }
      await navigate('/place/nanaimo#study', '#study ' + chartLine);
      await page.locator('#study .study-group summary').first().press('Enter');
      await page.locator('#study .study-school').first().waitFor();
      await check();
      await page.getByRole('link', { name: 'Check PGWP listings', exact: true }).first().press('Enter');
      await page.locator('.study-school').first().waitFor();
      assert.equal(await page.getByLabel('Place', { exact: true }).inputValue(), 'nanaimo');
      assert.equal(await page.getByLabel('Place', { exact: true }).locator('option').count(), 144);
      assert.equal(await page.getByRole('checkbox', { name: /Listed as offering/ }).isChecked(), true);
      await check();
      await navigate('/study/students?place=wolfville', '.study-rank-table a[href*="wolfville"]');
      await page.getByLabel('Time series').selectOption('monthly');
      await page.getByRole('heading', { name: 'Monthly study permit flows' }).waitFor();
      await check();
      await navigate('/study/students?place=tofino', chartLine);
      await page.getByText(/No school in the permit workbook/).waitFor();
      if (width === 320) {
        const select = page.getByLabel('Choose a place');
        const choices = await select.locator('option').evaluateAll(options => options.map(o => [o.value, o.textContent.replace(/, [A-Z]{2}$/, '')]));
        assert.deepEqual(choices.map(([id]) => id).sort(), Object.keys(flows).sort());
        let measured = 0;
        for (const [id, name] of choices) {
          await select.selectOption(id);
          await page.getByRole('heading', { name: 'Study permits in ' + name, exact: true }).waitFor();
          await page.locator(chartLine).first().waitFor({ state: 'attached' });
          const local = flows[id].includedSchools > 0;
          const panel = page.locator('.study-permits');
          assert.equal(await panel.locator('.study-kpis').count(), local ? 1 : 0, id);
          assert.equal((await panel.innerText()).includes('The chart below covers'), !local, id);
          if (local) measured++;
          await check();
        }
        console.log(`Verified ${measured} local charts and ${choices.length - measured} destination fallback charts`);
      }
      if (width === 320 || width === 1440) {
        for (const [id, area, territory] of [
          ['iqaluit', 'Nunavut', true], ['yellowknife', 'Northwest Territories', true],
          ['whitehorse', 'Yukon', true], ['nanaimo', 'British Columbia', false],
        ]) {
          const scope = territory ? 'Territorial' : 'Provincial';
          const label = territory ? 'Territory' : 'Province';
          const series = label.toLowerCase();
          const geography = area + ', ' + series + ' of intended destination';
          await navigate('/place/' + id + '?permitSeries=province#study', '#study ' + chartLine);
          const permit = page.locator('#study .study-permits');
          await permit.getByRole('heading', { name: scope + ' monthly permit holders' }).waitFor();
          if (flows[id].includedSchools) {
            const menu = permit.getByLabel('Time series');
            assert.equal(await menu.locator('option:checked').innerText(), label + ' · Monthly intended destination');
          }
          const content = await permit.innerText();
          assert.ok(content.includes(scope + ' context · ' + area), id);
          assert.ok(content.includes(geography), id);
          await page.getByRole('region', { name: scope + ' tuition' }).waitFor();
          const download = page.waitForEvent('download');
          await permit.getByRole('button', { name: 'Download chart data (CSV)' }).press('Enter');
          const file = await download;
          assert.equal(file.suggestedFilename(), id + '-study-permits-' + series + '.csv');
          const rows = fs.readFileSync(await file.path(), 'utf8').split(/\r?\n/).slice(1);
          assert.equal(rows.length, permits.months.length);
          assert.ok(rows.every(row => row.includes(`,"${series}","${geography}",`)), id);
          await check();
        }
        console.log(width + 'px verified territorial and provincial geography in controls, charts, tuition and CSV');
      }
      await navigate('/jobs/occupation/31301?place=nanaimo#study-routes', 'a[href*="q=51.38"]');
      await page.locator('a[href*="q=51.38"]').first().press('Enter');
      await page.getByRole('heading', { name: 'Occupations reported for CIP 51.38' }).waitFor();
      assert.equal(await page.locator(internalLink('/jobs/occupation/31301?place=nanaimo#licensing')).count() > 0, true);
      await check();
      const nurse = page.locator('tr').filter({ hasText: '51.3801' }).first();
      await nurse.getByRole('link', { name: 'Tuition and graduate earnings' }).press('Enter');
      await page.locator('.study-earnings-table').first().waitFor();
      assert.equal(await page.getByLabel('Province or territory', { exact: true }).inputValue(), 'BC');
      assert.match(await page.getByRole('combobox', { name: 'Field of study', exact: true }).inputValue(), /51\.3801/);
      assert.equal(new URL(page.url()).searchParams.get('field'), '51.3801');
      await check();
      await page.getByRole('link', { name: 'Browse schools by location' }).press('Enter');
      await page.getByText(/You looked up CIP 51.3801/).waitFor();
      await check();
      await navigate('/?metric=study_dli_pgwp_count&place=nanaimo', '[data-id="nanaimo"][aria-label*="listed PGWP programs:"]');
      const expand = page.locator('.sheet__handle[aria-expanded="false"]');
      if (await expand.count()) await expand.press('Enter');
      await page.locator(internalLink('/place/nanaimo#study')).first().waitFor();
      await check();
      await navigate('/compare?compare=nanaimo,saguenay,red-deer', 'table');
      await page.getByText(/DLIs with listed PGWP/).first().waitFor({ state: 'attached' });
      await check();
      await page.close();
      console.log(width + 'px passed campus, PGWP, monthly series, licence, cost, school, map and compare checks');
    }
  } finally { await browser.close(); }
}

run().catch(e => { console.error(e); process.exitCode = 1; });
