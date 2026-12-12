// Targeted arithmetic checks for src/model (budget + pay). Run: node scripts/check-model.mjs
import { buildSync } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const out = mkdtempSync(join(tmpdir(), 'nw-model-'));
for (const f of ['budget', 'pay', 'student', 'payroll'])
  buildSync({ entryPoints: [`src/model/${f}.ts`], outfile: join(out, `${f}.mjs`), format: 'esm', platform: 'node', logLevel: 'error' });
const { computeBudget, mbmScale, mbmMonthly } = await import(join(out, 'budget.mjs'));
const { grossMonthly, rentShareOfPay } = await import(join(out, 'pay.mjs'));
const L = (id, amount, origin = 'user') => ({ id, label: id, amount, origin });
let n = 0; const ok = (name) => { n++; console.log('ok', name); };

// 1. Typical deficit: income 3000, spending 1800 rent + 700 food + 300 other = 2800 → balance +200 (not drawn)
let r = computeBudget({ takeHomeMonthly: 3000, savings: 12000, recurring: [L('rent', 1800, 'sourced'), L('food', 700, 'estimate'), L('other', 300)], oneTime: [L('flights', 2000)] });
assert.equal(r.monthlySpending, 2800); assert.equal(r.monthlyBalance, 200); assert.equal(r.oneTimeTotal, 2000);
assert.equal(r.savingsAfterArrival, 10000); assert.deepEqual(r.runwayWithIncome, { kind: 'not_drawn' });
assert.equal(r.runwayNoIncome.kind, 'months'); assert.ok(Math.abs(r.runwayNoIncome.months - 10000 / 2800) < 1e-9); ok('surplus + no-income runway');

// 2. Deficit with income: income 2000 → draw 800/month → 12.5 months
r = computeBudget({ takeHomeMonthly: 2000, savings: 12000, recurring: [L('rent', 1800), L('food', 700), L('other', 300)], oneTime: [L('flights', 2000)] });
assert.equal(r.monthlyBalance, -800); assert.equal(r.runwayWithIncome.kind, 'months'); assert.equal(r.runwayWithIncome.months, 12.5); ok('deficit runway');

// 3. Zero spending → savings never drawn, no division by zero
r = computeBudget({ takeHomeMonthly: null, savings: 5000, recurring: [L('rent', 0)], oneTime: [] });
assert.equal(r.monthlySpending, 0); assert.deepEqual(r.runwayNoIncome, { kind: 'not_drawn' }); assert.equal(r.runwayWithIncome.kind, 'unknown'); ok('zero spending');

// 4. Missing rent → runway unknown (not computed as if rent were $0)
r = computeBudget({ takeHomeMonthly: 3000, savings: 10000, recurring: [L('rent', null), L('food', 600)], oneTime: [] });
assert.equal(r.runwayNoIncome.kind, 'unknown'); assert.deepEqual(r.missingRecurring, ['rent']); ok('missing rent blocks runway');

// 5. Missing savings → unknown; one-time costs above savings → exhausted
assert.equal(computeBudget({ takeHomeMonthly: 1000, savings: null, recurring: [L('rent', 900)], oneTime: [] }).runwayNoIncome.kind, 'unknown');
assert.equal(computeBudget({ takeHomeMonthly: 0, savings: 1000, recurring: [L('rent', 900)], oneTime: [L('deposit', 1500)] }).runwayNoIncome.kind, 'exhausted');
ok('missing savings / exhausted');

r = computeBudget({ takeHomeMonthly: 4500, savings: 1000, recurring: [L('rent', 1900)], oneTime: [L('travel', 1500)] });
assert.equal(r.monthlyBalance, 2600);
assert.equal(r.savingsAfterArrival, -500);
assert.equal(r.runwayWithIncome.kind, 'exhausted');
assert.equal(r.runwayNoIncome.kind, 'exhausted');
ok('monthly surplus cannot finance the initial shortfall');

r = computeBudget({ takeHomeMonthly: 0.3, savings: 0.3, recurring: [L('rent', 0.1), L('other', 0.2)], oneTime: [L('travel', 0.1), L('fees', 0.2)] });
assert.equal(r.monthlyBalance, 0);
assert.equal(r.savingsAfterArrival, 0);
assert.equal(r.runwayWithIncome.kind, 'not_drawn');
assert.equal(r.runwayNoIncome.kind, 'exhausted');
ok('cent totals prevent phantom deficits at break-even');

// 6. Negative or NaN inputs are clamped/ignored, never negative spending
r = computeBudget({ takeHomeMonthly: -500, savings: NaN, recurring: [L('rent', -100), L('food', 200)], oneTime: [] });
assert.equal(r.monthlySpending, 200); assert.equal(r.monthlyBalance, -200); assert.equal(r.savingsAfterArrival, null); ok('clamping');

// 7. MBM square-root scale reproduces the published 2025 family-of-4 → 1/2/3/5 values (Agent A check)
assert.equal(Math.round(mbmScale(62880, 1)), 31440); assert.equal(Math.round(mbmScale(62880, 2)), 44463);
assert.equal(Math.round(mbmScale(62880, 3)), 54456); assert.equal(Math.round(mbmScale(62880, 5)), 70302);
assert.equal(mbmMonthly(null, 2), null); ok('MBM equivalence scale');

// 8. Pay: $30/h × 37.5 × 52 / 12 = $4,875/month; annual cell 60,000 → 5,000; rent share
assert.equal(grossMonthly(30, false), 4875); assert.equal(grossMonthly(60000, true), 5000); assert.equal(grossMonthly(null, false), null);
assert.equal(rentShareOfPay(1500, 5000), 0.3); assert.equal(rentShareOfPay(null, 5000), null); assert.equal(rentShareOfPay(1500, null), null); ok('pay conversions');
const { studentCosts, livingMinimum, fundsDifference, DEFAULT_STUDENT } = await import(join(out, 'student.mjs'));
const rates = { tuition: { value: 31057 }, permit: { value: 150 }, individual: { value: 85 }, family: { value: 170 },
  familyMinimums: [23448, 29192, 35888, 43572, 49419, 55736, 62054], additionalPerson: 6318 };
const school = { ...DEFAULT_STUDENT, biometrics: 'individual', tuition: { province: 'NS', placeId: 'halifax', level: 'undergraduate', value: 24000 } };
let study = studentCosts(school, 'NS', 1, rates, 'halifax');
assert.equal(study.tuition.amount, 24000);
assert.equal(study.tuition.origin, 'user');
assert.equal(study.recurring[0].amount, 2000);
const withCents = studentCosts({ ...school, books: 75.50, tuition: { ...school.tuition, value: 12345.50 } }, 'NS', 1, rates, 'halifax');
assert.equal(withCents.tuition.amount, 12345.50);
assert.equal(withCents.recurring.find(line => line.id === 'study_books').amount, 75.50);
assert.equal(withCents.recurring.find(line => line.id === 'study_reserve').amount, 12345.50 / 12);
ok('student tuition, books and reserve retain entered cents');
let arrival = computeBudget({ savings: 50000, takeHomeMonthly: 0, recurring: [L('rent', 1000), ...study.recurring], oneTime: study.oneTime });
assert.equal(arrival.oneTimeTotal, 24235);
assert.equal(arrival.savingsAfterArrival, 25765);
assert.equal(fundsDifference(arrival.savingsAfterArrival, study.minimum), 2317);
assert.equal(studentCosts(school, 'ON', 1, rates, 'ottawa').tuition.amount, 31057);
assert.equal(studentCosts(school, 'NS', 1, rates, 'another-city').tuition.amount, 31057);
assert.equal(studentCosts({ ...school, level: 'graduate' }, 'NS', 1, rates, 'halifax').tuition.amount, 31057);
ok('first-year provincial override, permit, biometrics, monthly reserve and available funds');

study = studentCosts({ ...DEFAULT_STUDENT, familySize: 8, biometrics: 'family', books: 45, reserve: false }, 'MB', 2, rates);
assert.equal(study.people, 8);
assert.equal(study.minimum, 68372);
assert.equal(study.biometrics.amount, 170);
assert.deepEqual(study.recurring.map(l => [l.id, l.amount]), [['study_books', 45]]);
assert.equal(studentCosts({ ...DEFAULT_STUDENT, biometrics: 'family' }, 'MB', 1, rates).biometrics.amount, null);
assert.equal(studentCosts({ ...DEFAULT_STUDENT, biometrics: 'none' }, 'MB', 1, rates).biometrics.amount, 0);
assert.equal(livingMinimum('QC', 1, rates.familyMinimums, 6318), null);
assert.equal(livingMinimum(null, 1, rates.familyMinimums, 6318), null);
assert.equal(livingMinimum('NS', 2, [], null), null);
ok('family cap, family size above seven, optional books and reserve, Quebec and missing official amount');

study = studentCosts(DEFAULT_STUDENT, 'YT', 1, { ...rates, tuition: { value: null } });
arrival = computeBudget({ savings: 50000, takeHomeMonthly: 2000, recurring: [L('rent', 900), ...study.recurring], oneTime: study.oneTime });
assert.equal(arrival.oneTimeTotal, null);
assert.equal(arrival.monthlyBalance, null);
assert.equal(arrival.savingsAfterArrival, null);
assert.deepEqual(arrival.missingOneTime, ['First-year tuition', 'Biometrics fee']);
assert.equal(arrival.runwayNoIncome.kind, 'unknown');
assert.ok(!arrival.runwayNoIncome.missing.includes('savings'));
assert.equal(fundsDifference(arrival.savingsAfterArrival, study.minimum), null);
ok('unknown tuition and undecided biometrics prevent incomplete totals, runways and proof-of-funds comparisons');

const { payroll, requiredGross } = await import(join(out, 'payroll.mjs'));
// Independent $50,000 annual salary worksheets, see docs/PAYROLL.md.
const provincial = {
  AB: [1891.94, 1862.50], BC: [1859.33, 1864.25], MB: [3357.86, 3367.37],
  NB: [3078.90, 3053.80], NL: [3181.24, 2894.01], NS: [4173.70, 4077.69],
  NT: [1664.99, 1642.22], NU: [1070.37, 1053.45], ON: [2288.18, 2278.89],
  PE: [3604.27, 3612.63], QC: [4078.62, 3988.74],
  SK: [2733.91, 2635], YT: [1821.78, 1797.58],
};
for (const [code, amounts] of Object.entries(provincial)) {
  for (const [i, expected] of amounts.entries()) {
    const year = 2026 + i;
    const employee = payroll(50000, code, year);
    assert.equal(employee.provincial, expected, code + year);
    if (code !== 'QC') assert.equal(employee.federal, [3985.14, 3932.22][i]);
    const northern = code === 'NU' || code === 'NT';
    assert.equal(employee.payrollTax, northern ? 1000 : 0);
    assert.equal(payroll(0, code, year).monthly, 0);
    for (const monthly of [0, 800, 1700, 3100, 5000, 12000, 30000]) {
      const salary = requiredGross(monthly, code, year);
      assert.ok(payroll(salary, code, year).annual >= monthly * 12);
      if (salary > 0) assert.ok(payroll(salary - 1, code, year).annual < monthly * 12);
    }
  }
}
assert.equal(requiredGross(10453, 'ON', 2027), 187317);
assert.equal(requiredGross(7317.47, 'YT', 2026), 118172);
ok('provincial income tax and salary targets across 13 jurisdictions and two years');
for (const [code, net, topBracketTax] of [
  ['NT', [39768.12, 39931.81], [18158.07, 17906.72]],
  ['NU', [40362.74, 40520.58], [13456.33, 13212.28]],
]) {
  for (const [i, expected] of net.entries()) {
    const year = 2026 + i;
    assert.equal(payroll(50000, code, year).annual, expected);
    assert.equal(payroll(5000, code, year).payrollTax, 100);
    const highSalary = payroll(200000, code, year);
    assert.equal(highSalary.payrollTax, 4000);
    assert.equal(highSalary.provincial, topBracketTax[i]);
  }
}
ok('territorial payroll tax applies to full gross pay for local employees');
assert.deepEqual(payroll(50000, 'QC', 2026), {
  annual: 38824.16, monthly: 3235.35, pension: 2929.5, insurance: 650, parental: 215, federal: 3302.72, provincial: 4078.62, payrollTax: 0,
});
assert.equal(payroll(200000, 'QC', 2027).parental, 455.80);
assert.equal(payroll(200000, 'QC', 2026).pension, 4895.30);
assert.equal(payroll(200000, 'ON', 2026).pension, 4646.45);
assert.equal(payroll(200000, 'ON', 2027).pension, 4637);
assert.equal(payroll(200000, 'ON', 2027).insurance, 1161.12);
assert.equal(payroll(22000, 'ON', 2026).provincial, 271.62);
assert.equal(payroll(25000, 'BC', 2026).provincial, 0);
ok('Quebec abatement and QPIP, pension and EI caps, Ontario health premium and BC reduction');

// PDOC version 2026-12-03. Compare a rounded annual average with an actual pay period.
// See docs/PAYROLL.md for the inputs, Quebec tables and 2026 midyear adjustments.
function checkPayPeriod(code, year, periods, gross, expected) {
  const employee = payroll(gross * periods, code, year);
  for (const [field, amount] of Object.entries(expected)) {
    const actualCents = Math.round(Math.round(employee[field] * 100) / periods);
    assert.ok(Math.abs(actualCents - Math.round(amount * 100 + 1e-7)) <= 1,
      `${code} ${year} ${periods} payments of ${gross}, ${field}: ${actualCents / 100} vs ${amount}`);
  }
}

// Each pair contains PDOC's provincial or territorial income tax and net pay.
// Use 13 cheques at each rate for the two midyear changes affecting this salary.
const biweekly = {
  AB: [[79.19, 1621.94], [78.08, 1628.62]],
  BC: [[(70.10 + 84.17) / 2, (1631.03 + 1616.96) / 2], [77.33, 1629.37]],
  MB: [[139.50, 1561.63], [139.89, 1566.81]],
  NB: [[125.97, 1575.16], [125.02, 1581.68]],
  NL: [[(140.71 + 127.96) / 2, (1560.42 + 1573.17) / 2], [123.30, 1583.40]],
  NS: [[172.89, 1528.24], [169.21, 1537.49]],
  NT: [[68.78, 1632.35], [67.91, 1638.79]],
  NU: [[44.38, 1656.75], [43.74, 1662.96]],
  ON: [[92.06, 1609.07], [91.72, 1614.98]],
  PE: [[149.67, 1551.46], [150.01, 1556.69]],
  QC: [[0, 1729.35], [0, 1731.62]],
  SK: [[113.59, 1587.54], [109.80, 1596.90]],
  YT: [[75.21, 1625.92], [74.29, 1632.41]],
};
assert.deepEqual(Object.keys(biweekly).sort(), Object.keys(provincial).sort());
for (const [code, amounts] of Object.entries(biweekly)) {
  for (const [i, [tax, net]] of amounts.entries()) {
    // PDOC already deducts QPP. Add only the items omitted from its Quebec or northern net pay.
    const quebec = code === 'QC';
    const quebecTax = quebec ? [168.92, 165.46][i] : 0;
    const parental = quebec ? 8.64 : 0;
    const payrollTax = code === 'NT' || code === 'NU' ? 40.20 : 0;
    checkPayPeriod(code, 2026 + i, 26, 2010, {
      federal: (quebec ? [136.37, 134.30] : [164.52, 162.51])[i],
      pension: quebec ? 118.15 : [111.59, 107.83][i],
      insurance: (quebec ? [26.13, 25.93] : [32.76, 32.96])[i],
      provincial: tax + quebecTax, parental, payrollTax,
      annual: net - quebecTax - parental - payrollTax,
    });
  }
}
ok('biweekly pay across 13 jurisdictions against CRA PDOC and Revenu Québec tables');

checkPayPeriod('BC', 2027, 52, 600, { federal: 28.74, provincial: 7.50, pension: 30.63, insurance: 9.84, annual: 523.29 });
checkPayPeriod('ON', 2026, 12, 1800, { federal: 25.88, provincial: 17.54, pension: 89.75, insurance: 29.34, annual: 1637.49 });
checkPayPeriod('ON', 2027, 24, 2650, { federal: 245.31, provincial: 135.08, pension: 143.99, insurance: 43.46, annual: 2082.16 });
ok('weekly, semi-monthly and monthly salary deductions against CRA PDOC');

// Carry each PDOC result's year-to-date balances into the next month, including CPP2.
const alberta = payroll(8000 * 12, 'AB', 2027);
assert.equal(alberta.pension, 4209 + 428);
assert.equal(alberta.insurance, 1161.12);
const pdocNet = 8 * 5893.08 + 5912.76 + 6144 + 6238.28 + 6444;
for (const [field, total] of Object.entries({ federal: 12311.22, provincial: 6006.98, annual: pdocNet })) {
  assert.ok(Math.abs(Math.round((alberta[field] - total) * 100)) <= 6, `Alberta 2027 annual ${field}`);
}
ok('twelve consecutive CRA PDOC payments through EI, CPP and CPP2 limits');

// TP-1015.F-V appendix 3 totals for a full year of 26 pays, including second additional QPP.
assert.equal(payroll(4000 * 26, 'QC', 2026).pension, 4895.30);
assert.equal(payroll(4100 * 26, 'QC', 2027).pension, 5039.60);
ok('QPP contributions at both ceilings in the Revenu Québec worked examples');

for (const args of [[50000, 'XX', 2026], [50000, 'Federal', 2026], [1, 'ON', 2025], [-1, 'ON', 2026], [NaN, 'ON', 2026]]) {
  assert.equal(payroll(...args), null);
  assert.equal(requiredGross(...args), null);
}
assert.equal(requiredGross(1e9, 'ON', 2027), null);
ok('unsupported payroll cases and out-of-range costs produce no salary estimate');
console.log(`${n} model checks passed`);
