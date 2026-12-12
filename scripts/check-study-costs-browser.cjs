const assert = require('node:assert/strict');

module.exports = async function checkStudyCosts(browser, base, data, pagesOnly = false) {
  const due = Date.parse(data.sources.funds.reviewDue + 'T00:00:00Z');
  const publicKeys = new Set(['place', 'student', 'unit', 'noc', 'compare']);
  const onlyPublic = url => [...new URL(url, base).searchParams].every(([key, value]) =>
    publicKeys.has(key) || (key === 'rentBasis' && ['asking', 'cmhc'].includes(value)));
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 950 } });
    // Exercise the reviewed fees independently of the date on which CI runs.
    await context.clock.setFixedTime(due - 1);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const requests = [];
    page.on('request', r => requests.push(r.url()));
    try {
      await page.goto(base + '/study/costs?province=ON&qualification=11&field=45.0701');
      const feeSection = page.getByRole('region', { name: 'Average international tuition' });
      const tuition = page.getByTestId('international-tuition');
      await feeSection.getByText(/Ontario · graduate degree programs · Social and behavioural sciences, and legal studies/).waitFor();
      await page.getByText(/Geomatics BA\/BSc, Geographic Information Systems\/Science BA\/BSc/).waitFor();
      await page.getByText(/degrees shown beside named programs apply only to those programs/).waitFor();
      const field = page.getByRole('combobox', { name: 'Field of study', exact: true });
      const options = page.getByRole('listbox', { name: 'Field of study' }).getByRole('option');
      async function selectField(code) {
        await field.fill(code === 'all' ? 'All fields' : code.replace('.', ''));
        await options.first().waitFor();
        await field.press('Enter');
        await page.waitForFunction(code => new URLSearchParams(location.search).get('field') === code, code);
      }
      await page.getByRole('button', { name: /^Clear 45\.0701 .*Geography/ }).waitFor();
      assert.match(await field.inputValue(), /^45\.0701 .*Geography/);
      assert.equal(await page.getByLabel('Graduate qualification').inputValue(), '11');
      const year = feeSection.getByRole('combobox', { name: 'Academic year', exact: true });
      if (await year.inputValue() !== '2026/2027') await year.selectOption('2026/2027');
      await tuition.filter({ hasText: /^\$23,079$/ }).waitFor();
      await feeSection.getByText(/37-10-0006-01/).first().waitFor();
      assert.equal(await page.getByText(/undergraduate tuition group only/).count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      await field.click();
      await field.pressSequentially('economic');
      assert.ok(await options.count() > 1);
      const first = await field.getAttribute('aria-activedescendant');
      await field.press('ArrowDown');
      assert.notEqual(await field.getAttribute('aria-activedescendant'), first);
      await field.press('ArrowUp');
      assert.equal(await field.getAttribute('aria-activedescendant'), first);
      await field.fill('no-such-field-123456');
      assert.equal(await options.count(), 0);
      assert.equal(await field.getAttribute('aria-activedescendant'), null);
      await field.press('Escape');
      assert.equal(await field.getAttribute('aria-expanded'), 'false');
      assert.match(await field.inputValue(), /^45\.0701 .*Geography/);
      assert.equal(new URL(page.url()).searchParams.get('field'), '45.0701');
      await field.fill('Econometrics');
      assert.equal(await options.count(), 1);
      await field.press('Enter');
      await page.getByText(/CIP 45\.0603\. Figures describe/).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('field'), '45.0603');
      await page.reload();
      await page.getByText(/CIP 45\.0603\. Figures describe/).waitFor();
      await page.getByRole('button', { name: /^Clear 45\.0603 .*Econometrics/ }).waitFor();
      assert.match(await field.inputValue(), /Econometrics/);
      assert.equal(await page.getByText(/Geomatics BA\/BSc/).count(), 0);
      assert.equal(await tuition.innerText(), '$23,079');

      await page.goto(base + '/study/costs?province=ON');
      await tuition.waitFor();
      assert.equal(await tuition.textContent(), '$' + data.byProvince.ON.undergraduate.value.toLocaleString('en-CA'));
      await page.getByRole('heading', { name: 'Two years after graduation' }).waitFor();
      const earnings = page.locator('#graduate-result').locator('..');
      assert.ok(/Canadian and international students/.test(await earnings.innerText()));
      await page.getByRole('combobox', { name: 'Academic year', exact: true }).selectOption('2016/2017');
      assert.equal(new URL(page.url()).searchParams.get('year'), '2016/2017');
      await selectField('51.3808');
      await page.getByText(/The listed degree credentials support the graduate tuition group only/).waitFor();
      await page.getByText(/TLAC Appendix A · 51\.3808 Nursing science \(MS, MSc, PhD\)/).waitFor();
      assert.equal(await tuition.count(), 0);
      await page.getByLabel('Graduate qualification').selectOption('11');
      await tuition.waitFor();
      assert.notEqual(await tuition.innerText(), 'Unavailable');
      await selectField('51.1201');
      await page.getByLabel('Graduate qualification').selectOption('8');
      await earnings.getByText(/Post-baccalaureate non-graduate diploma/).waitFor();
      const international = earnings.getByRole('row', { name: /^International students/ });
      assert.equal(await international.count(), 2);
      assert.ok((await international.allInnerTexts()).every(t => t.includes('Not published') && !t.includes('Suppressed')));
      await selectField('51.3801');
      await page.getByRole('link', { name: 'See this code in the IRCC field list' }).waitFor();
      await page.getByLabel('Graduate qualification').selectOption('4');
      await page.getByText('These fee tables cover full-time undergraduate and graduate degree programs.', { exact: false }).waitFor();
      await selectField('all');
      await page.getByLabel('Graduate qualification').selectOption('7');
      await page.getByLabel('Province or territory').selectOption('NU');
      await page.getByText(/Territories.*location of the public institution/).waitFor();
      await tuition.filter({ hasText: /^Unavailable$/ }).waitFor();
      assert.ok((await earnings.innerText()).includes('Suppressed') || /suppressed/i.test(await earnings.innerText()));
      await selectField('51.3801');
      await feeSection.getByText(/37-10-0005-01/).first().waitFor();
      await page.getByLabel('Graduate qualification').selectOption('11');
      await feeSection.getByText(/37-10-0006-01/).first().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      if (pagesOnly) {
        assert.deepEqual(errors, []);
        continue;
      }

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
      const programLevel = page.getByLabel('Program level for tuition');
      await programLevel.selectOption('other');
      const breakdown = page.getByRole('region', { name: 'Where the monthly money goes' });
      await breakdown.getByText(/monthly tuition reserve/i).first().waitFor();
      const footer = await breakdown.locator('tfoot').innerText();
      assert.match(footer, /known|subtotal|incomplete/i);
      assert.doesNotMatch(footer, /^total\b/i);
      assert.match(await breakdown.getByRole('img').getAttribute('aria-label'), /known|subtotal|incomplete/i);
      await programLevel.selectOption('undergraduate');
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
      console.log(width + 'px Ontario graduate Geography, tuition, cohorts, northern coverage, family costs, keyboard inputs and private budget sharing passed');
    } finally { await context.close(); }
  }
  if (pagesOnly) return;
  const expired = await browser.newPage();
  try {
    // Simulate an unchanged published snapshot at midnight on its 90-day review deadline.
    await expired.clock.setFixedTime(due);
    await expired.goto(base + '/study');
    await expired.getByText(/This guidance needs review/).first().waitFor();
    assert.equal(await expired.getByText(/IRCC has revised/).count(), 0);
    await expired.goto(base + '/study/fields');
    await expired.getByText(/Check the current field requirement/).waitFor();
    assert.equal(await expired.locator('.study-guidance').count(), 0);
    await expired.goto(base + '/budget?place=halifax&student=1');
    await expired.getByText(/IRCC fee schedule needs review/).waitFor();
    await expired.getByRole('link', { name: 'Check the current IRCC amounts' }).waitFor();
    await expired.getByRole('textbox', { name: 'Household take-home income per month (net, after tax)' }).fill('500');
    await expired.getByText(/Check the current off-campus work limits/).waitFor();
    assert.equal(await expired.getByText(/the annual living-expense amount for/).count(), 0);
    console.log('Study, PGWP and student budget stop using an unchanged snapshot on its review date.');
  } finally { await expired.close(); }

  const failed = await browser.newPage();
  await failed.clock.setFixedTime(due - 1);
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

  const partial = await browser.newPage();
  try {
    await partial.route('**/data/study/outcomes.json', route => route.fulfill({ status: 503, body: 'Unavailable' }));
    await partial.route('**/data/study/pgwp-fields.json', route => route.fulfill({ status: 503, body: 'Unavailable' }));
    await partial.goto(base + '/study/costs?province=ON&qualification=9&tuitionLevel=undergraduate&field=51.1201');
    await partial.getByText('Graduate earnings table could not be loaded', { exact: true }).waitFor();
    const field = partial.getByRole('combobox', { name: 'Field of study', exact: true });
    const fee = partial.getByTestId('international-tuition');
    await fee.waitFor();
    assert.equal(await partial.getByLabel('Graduate qualification').inputValue(), '9');
    assert.equal(await partial.getByLabel('Tuition level reported by your school').inputValue(), 'undergraduate');
    assert.equal(await field.inputValue(), 'CIP 51.1201');
    assert.equal(await fee.innerText(), '$98,967');
    await partial.goto(base + '/study/costs?province=ON&field=13.0101');
    await fee.waitFor();
    assert.equal(await field.inputValue(), 'CIP 13.0101');
    console.log('Professional tuition and selected CIP remain available when the graduate and directory requests fail');
  } finally { await partial.close(); }

  const context = await browser.newContext({ locale: 'fr-CA' });
  const french = await context.newPage();
  try {
    await french.goto(base + '/budget?place=halifax&student=1');
    const fee = french.getByRole('textbox', { name: 'First-year tuition' });
    const books = french.getByRole('textbox', { name: 'Textbooks and supplies per month' });
    const shareButton = french.getByRole('button', { name: 'Share these numbers' });
    const shareLink = french.getByRole('textbox', { name: 'Link with your numbers' });
    await books.fill('1 2 3,45');
    await books.press('Tab');
    assert.equal(await books.getAttribute('aria-invalid'), 'true');
    await french.getByRole('alert').filter({ hasText: 'Enter an amount' }).waitFor();
    await books.fill('75,50');
    await fee.fill('12\u00a0345,50');
    await fee.press('Tab');
    await shareButton.click();
    let link = new URL(await shareLink.inputValue());
    assert.equal(link.searchParams.get('st_tuition'), '12345.5');
    assert.equal(link.searchParams.get('st_books'), '75.5');
    await french.goto(base + '/budget?place=toronto&student=1');
    await french.getByLabel('Program level for tuition').selectOption('graduate');
    await shareButton.click();
    link = new URL(await shareLink.inputValue());
    assert.doesNotMatch(link.search, /12345|halifax|st_tuition|st_geo|st_place/);
    await french.goto(base + '/compare?compare=toronto,winnipeg&student=1');
    const sharing = french.getByRole('checkbox', { name: /Include the complete budget scenario/ });
    await sharing.click();
    await french.locator('.cmp-share input:checked').waitFor();
    await french.waitForFunction(() => new URLSearchParams(location.search).has('st_books'));
    assert.doesNotMatch(french.url(), /12345|halifax|st_tuition|st_geo|st_place/);
    assert.equal(new URL(french.url()).searchParams.get('st_books'), '75.5');
    await sharing.click();
    await french.locator('.cmp-share input:not(:checked)').waitFor();
    // An override can apply to a secondary compared place. A fresh recipient needs that place and level.
    await french.goto(base + '/budget?place=toronto&student=1');
    await fee.fill('28\u202f912,50');
    await fee.press('Tab');
    await french.goto(base + '/compare?compare=winnipeg,toronto&student=1');
    await sharing.click();
    await french.locator('.cmp-share input:checked').waitFor();
    await french.waitForFunction(() => new URLSearchParams(location.search).has('st_tuition'));
    const sharedUrl = french.url();
    assert.equal(new URL(sharedUrl).searchParams.get('st_place'), 'toronto');
    const spending = french.getByRole('row', { name: /Monthly spending/ }).first();
    await spending.locator('.cmp__val').nth(1).waitFor();
    const amounts = await spending.locator('.cmp__val').allTextContents();
    assert.equal(amounts.length, 2);
    const recipient = await browser.newPage({ locale: 'fr-CA' });
    try {
      await recipient.goto(sharedUrl);
      await recipient.getByRole('heading', { name: 'Full comparison' }).waitFor();
      const row = recipient.getByRole('row', { name: /Monthly spending/ }).first();
      await row.locator('.cmp__val').nth(1).waitFor();
      assert.deepEqual(await row.locator('.cmp__val').allTextContents(), amounts);
      await recipient.getByRole('link', { name: 'Edit on Budget' }).click();
      await recipient.getByRole('heading', { name: 'Arrival budget' }).waitFor();
      await recipient.goto(base + '/budget?place=toronto&student=1');
      const importedFee = recipient.getByRole('textbox', { name: 'First-year tuition' });
      await recipient.waitForFunction(() => [...document.querySelectorAll('input')].some(input => input.value === (28912.5).toLocaleString('fr-CA')));
      assert.equal(await importedFee.inputValue(), (28912.5).toLocaleString('fr-CA'));
      await recipient.goto(sharedUrl);
      await recipient.getByRole('button', { name: /Remove Toronto from the comparison/ }).first().click();
      await recipient.waitForFunction(() => !new URLSearchParams(location.search).has('st_tuition'));
      assert.doesNotMatch(recipient.url(), /toronto|28912/);
      console.log('French Canadian amounts and scoped tuition round-trip through Budget and a fresh Compare recipient');
    } finally { await recipient.close(); }
  } finally { await context.close(); }
};
