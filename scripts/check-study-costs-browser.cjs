const assert = require('node:assert/strict');

module.exports = async function checkStudyCosts(browser, base, data) {
  const publicKeys = new Set(['place', 'student', 'unit', 'noc', 'compare']);
  const onlyPublic = url => [...new URL(url, base).searchParams.keys()].every(k => publicKeys.has(k));
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 950 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const requests = [];
    page.on('request', r => requests.push(r.url()));
    try {
      await page.goto(base + '/study/costs?province=ON');
      const tuition = page.getByTestId('international-tuition');
      await tuition.waitFor();
      assert.equal(await tuition.textContent(), '$' + data.byProvince.ON.undergraduate.value.toLocaleString('en-CA'));
      await page.getByRole('heading', { name: 'Two years after graduation' }).waitFor();
      const earnings = page.locator('#graduate-result').locator('..');
      assert.ok(/Canadian and international students/.test(await earnings.innerText()));
      await page.getByRole('combobox', { name: 'Academic year', exact: true }).selectOption('2016/2017');
      assert.equal(new URL(page.url()).searchParams.get('year'), '2016/2017');
      await page.getByLabel('Field of study', { exact: true }).selectOption('51.3801');
      await page.getByRole('link', { name: 'See this code in the IRCC field list' }).waitFor();
      await page.getByLabel('Graduate qualification').selectOption('4');
      await page.getByText('These fee tables cover full-time undergraduate and graduate degree programs.', { exact: false }).waitFor();
      await page.getByLabel('Field of study', { exact: true }).selectOption('all');
      await page.getByLabel('Graduate qualification').selectOption('7');
      await page.getByLabel('Province or territory').selectOption('NU');
      await page.getByText(/Territories.*location of the public institution/).waitFor();
      assert.equal(await tuition.innerText(), 'Unavailable');
      assert.ok((await earnings.innerText()).includes('Suppressed') || /suppressed/i.test(await earnings.innerText()));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);

      requests.length = 0;
      await page.goto(base + '/budget?place=halifax');
      await page.getByRole('heading', { name: 'Arrival budget' }).waitFor();
      const toggle = page.getByLabel('Include tuition and study permit costs in this budget');
      assert.equal(await toggle.isChecked(), false);
      assert.ok(!requests.some(url => /study\/(student-budget|tuition|outcomes)\.json/.test(url)));
      await toggle.check();
      const fee = page.getByRole('textbox', { name: 'First-year tuition', exact: true });
      await page.waitForFunction(v => [...document.querySelectorAll('input')].some(input => input.value === v),
        data.byProvince.NS.undergraduate.value.toLocaleString('en-CA'));
      await fee.fill('24001');
      await fee.press('Tab');
      await page.getByLabel('Biometrics for this application').selectOption('individual');
      await page.getByRole('textbox', { name: 'Savings on arrival' }).fill('60000');
      await page.getByRole('textbox', { name: 'Textbooks and supplies per month' }).fill('75');
      await page.getByRole('textbox', { name: 'Household take-home income per month (net, after tax)' }).fill('3200');
      await page.getByRole('link', { name: 'IRCC off-campus work rules' }).waitFor();
      const funds = page.getByRole('region', { name: 'IRCC minimum for a study permit application' });
      const difference = 60000 - 24001 - data.permitFee - data.biometricsIndividual - data.familyMinimums[0];
      await funds.getByText('$' + difference.toLocaleString('en-CA') + ' above', { exact: true }).waitFor();
      await page.getByRole('spinbutton', { name: /People on this application/ }).fill('8');
      await funds.getByText('$' + (data.familyMinimums[6] + data.additionalPerson).toLocaleString('en-CA'), { exact: true }).waitFor();
      await page.getByRole('checkbox', { name: 'Save for next year’s tuition' }).uncheck();
      assert.ok(onlyPublic(page.url()));
      assert.ok(!requests.some(url => /study\/(tuition|outcomes)\.json/.test(url)), 'Budget loaded detailed education cubes');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      await page.getByRole('button', { name: 'Share these numbers', exact: true }).click();
      const share = await page.getByRole('textbox', { name: 'Link with your numbers' }).inputValue();
      assert.equal(new URL(share).searchParams.get('st_tuition'), '24001');
      assert.equal(new URL(share).searchParams.get('st_books'), '75');
      assert.ok(onlyPublic(page.url()));

      const recipient = await browser.newPage({ viewport: { width, height: 844 } });
      try {
        await recipient.goto(share);
        await recipient.getByText(/You opened a shared link/).waitFor();
        assert.ok(onlyPublic(recipient.url()));
        assert.equal(await recipient.getByRole('textbox', { name: 'First-year tuition' }).inputValue(), '24,001');
        assert.equal(await recipient.getByLabel('Biometrics for this application').inputValue(), 'individual');
        assert.equal(await recipient.getByLabel('Save for next year’s tuition').isChecked(), false);
        assert.equal(await recipient.getByRole('textbox', { name: 'Textbooks and supplies per month' }).inputValue(), '75');
        await recipient.goto(base + '/compare?compare=halifax,toronto,winnipeg&student=1');
        const edit = recipient.getByRole('link', { name: 'Edit on Budget' });
        await edit.waitFor();
        assert.ok(onlyPublic(await edit.getAttribute('href')));
        await edit.click();
        assert.equal(await recipient.getByRole('textbox', { name: 'First-year tuition' }).inputValue(), '24,001');
        assert.ok(onlyPublic(recipient.url()));
      } finally { await recipient.close(); }
      await page.goto(base + '/budget?place=gatineau&student=1');
      await page.getByRole('link', { name: /Quebec’s required financial capacity/ }).waitFor();
      assert.equal(await page.getByText(/the annual living-expense amount for/).count(), 0);
      assert.deepEqual(errors, []);
      console.log(width + 'px tuition, cohorts, northern coverage, family costs, keyboard inputs and private budget sharing passed');
    } finally { await context.close(); }
  }
  const failed = await browser.newPage();
  try {
    await failed.route('**/data/study/tuition.json', route => route.fulfill({ status: 503, body: 'Unavailable' }));
    await failed.goto(base + '/study/costs?province=ON');
    await failed.getByText('Tuition table could not be loaded', { exact: true }).waitFor();
    await failed.getByRole('heading', { name: 'Two years after graduation' }).waitFor();
    const stale = structuredClone(data);
    for (const key of ['fees', 'funds', 'work']) stale.sources[key].status = 'partial';
    await failed.route('**/data/study/student-budget.json', route => route.fulfill({ json: stale }));
    await failed.goto(base + '/budget?place=halifax&student=1');
    await failed.getByText(/IRCC fee schedule needs review/).waitFor();
    await failed.getByRole('link', { name: 'Check the current IRCC amounts' }).waitFor();
    await failed.getByRole('textbox', { name: 'Household take-home income per month (net, after tax)' }).fill('500');
    await failed.getByText(/Check the current off-campus work limits/).waitFor();
    assert.equal(await failed.getByText(/above the published living-expense amount/).count(), 0);
    console.log('Tuition source outage preserves graduate outcomes. Overdue policy evidence keeps the financial check unavailable.');
  } finally { await failed.close(); }
};
