import type { ProvinceCode } from '../types/contract';

export type TaxYear = 2026 | 2027;
type Schedule = [threshold: number, rate: number, constant: number][];
interface AnnualRules {
  basic: Record<Exclude<ProvinceCode, 'MB' | 'YT'>, number>;
  federalMax: number;
  federalMin: number;
  employment: number;
  pensionLimit: number;
  secondLimit: number;
  cppBase: number;
  eiLimit: number;
  ei: number;
  qcEi: number;
  parentalLimit: number;
  workersDeduction: number;
  ontario: [reduction: number, first: number, second: number];
  tax: Record<ProvinceCode | 'Federal', Schedule>;
}

// CRA T4127 (124th edition), chapters 1, 4 and 8. Full-year rates include
// the July 2026 revisions. Quebec uses TP-1015.F-V section 2. See docs/PAYROLL.md.
const rules: Record<TaxYear, AnnualRules> = {
  2026: {
    basic: { AB: 22769, BC: 13216, NB: 13664, NL: 13094, NS: 11932, NT: 18198, NU: 19659, ON: 12989, PE: 15000, QC: 18952, SK: 20381 },
    federalMax: 16452, federalMin: 14829, employment: 1501,
    pensionLimit: 74600, secondLimit: 85000, cppBase: 0.0495,
    eiLimit: 68900, ei: 0.0163, qcEi: 0.013, parentalLimit: 103000,
    workersDeduction: 1450, ontario: [300, 5818, 7446],
    tax: {
      Federal: [[0, 0.1400, 0], [58523, 0.2050, 3804], [117045, 0.2600, 10241], [181440, 0.2900, 15685], [258482, 0.3300, 26024]],
      AB: [[0, 0.0800, 0], [61200, 0.1000, 1224], [154259, 0.1200, 4309], [185111, 0.1300, 6160], [246813, 0.1400, 8628], [370220, 0.1500, 12331]],
      BC: [[0, 0.0560, 0], [50363, 0.0770, 1058], [100728, 0.1050, 3878], [115648, 0.1229, 5948], [140430, 0.1470, 9332], [190405, 0.1680, 13331], [265545, 0.2050, 23156]],
      MB: [[0, 0.1080, 0], [47000, 0.1275, 917], [100000, 0.1740, 5567]],
      NB: [[0, 0.0940, 0], [52333, 0.1400, 2407], [104666, 0.1600, 4501], [193861, 0.1950, 11286]],
      NL: [[0, 0.0870, 0], [44678, 0.1450, 2591], [89354, 0.1580, 3753], [159528, 0.1780, 6943], [223340, 0.1980, 11410], [285319, 0.2080, 14263], [570638, 0.2130, 17117], [1141275, 0.2180, 22823]],
      NS: [[0, 0.0879, 0], [30995, 0.1495, 1909], [61991, 0.1667, 2976], [97417, 0.1750, 3784], [157124, 0.2100, 9283]],
      NT: [[0, 0.0590, 0], [53003, 0.0860, 1431], [106009, 0.1220, 5247], [172346, 0.1405, 8436]],
      NU: [[0, 0.0400, 0], [55801, 0.0700, 1674], [111602, 0.0900, 3906], [181439, 0.1150, 8442]],
      ON: [[0, 0.0505, 0], [53891, 0.0915, 2210], [107785, 0.1116, 4376], [150000, 0.1216, 5876], [220000, 0.1316, 8076]],
      PE: [[0, 0.0950, 0], [33928, 0.1347, 1347], [65820, 0.1660, 3407], [106890, 0.1762, 4497], [142520, 0.1900, 6464], [200000, 0.2000, 8464]],
      SK: [[0, 0.1050, 0], [54532, 0.1250, 1091], [155805, 0.1450, 4207]],
      YT: [[0, 0.0640, 0], [58523, 0.0900, 1522], [117045, 0.1090, 3745], [181440, 0.1280, 7193], [500000, 0.1500, 18193]],
      QC: [[0, 0.14, 0], [54345, 0.19, 2717], [108680, 0.24, 8151], [132245, 0.2575, 10465]],
    },
  },
  2027: {
    basic: { AB: 23225, BC: 13216, NB: 14019, NL: 15495, NS: 12350, NT: 18672, NU: 20170, ON: 13261, PE: 15000, QC: 19549, SK: 21411 },
    federalMax: 16879, federalMin: 15214, employment: 1540,
    pensionLimit: 76700, secondLimit: 87400, cppBase: 0.0475,
    eiLimit: 70800, ei: 0.0164, qcEi: 0.0129, parentalLimit: 106000,
    workersDeduction: 1495, ontario: [306, 5940, 7603],
    tax: {
      Federal: [[0, 0.1400, 0], [60044, 0.2050, 3903], [120088, 0.2600, 10508], [186157, 0.2900, 16092], [265203, 0.3300, 26701]],
      AB: [[0, 0.0800, 0], [62424, 0.1000, 1248], [157344, 0.1200, 4395], [188813, 0.1300, 6283], [251750, 0.1400, 8801], [377625, 0.1500, 12577]],
      BC: [[0, 0.0560, 0], [50363, 0.0770, 1058], [100728, 0.1050, 3878], [115648, 0.1229, 5948], [140430, 0.1470, 9332], [190405, 0.1680, 13331], [265545, 0.2050, 23156]],
      MB: [[0, 0.1080, 0], [47000, 0.1275, 917], [100000, 0.1740, 5567]],
      NB: [[0, 0.0940, 0], [53693, 0.1400, 2470], [107388, 0.1600, 4618], [198902, 0.1950, 11579]],
      NL: [[0, 0.0870, 0], [46152, 0.1450, 2677], [92303, 0.1580, 3877], [164792, 0.1780, 7173], [230710, 0.1980, 11787], [294734, 0.2080, 14734], [589469, 0.2130, 17681], [1178938, 0.2180, 23576]],
      NS: [[0, 0.0879, 0], [32080, 0.1495, 1976], [64160, 0.1667, 3080], [100827, 0.1750, 3917], [162624, 0.2100, 9608]],
      NT: [[0, 0.0590, 0], [54381, 0.0860, 1468], [108765, 0.1220, 5384], [176827, 0.1405, 8655]],
      NU: [[0, 0.0400, 0], [57252, 0.0700, 1718], [114503, 0.0900, 4008], [186156, 0.1150, 8662]],
      ON: [[0, 0.0505, 0], [55023, 0.0915, 2256], [110049, 0.1116, 4468], [150000, 0.1216, 5968], [220000, 0.1316, 8168]],
      PE: [[0, 0.0950, 0], [33928, 0.1347, 1347], [65820, 0.1660, 3407], [106890, 0.1762, 4497], [142520, 0.1900, 6464], [200000, 0.2000, 8464]],
      SK: [[0, 0.1050, 0], [55950, 0.1250, 1119], [159856, 0.1450, 4316]],
      YT: [[0, 0.0640, 0], [60044, 0.0900, 1561], [120088, 0.1090, 3843], [186157, 0.1280, 7380], [500000, 0.1500, 18380]],
      QC: [[0, 0.14, 0], [56055, 0.19, 2802], [112105, 0.24, 8408], [136410, 0.2575, 10795]],
    },
  },
};

const cents = (value: number) => Math.round(value * 100 + 1e-7) / 100;
const positive = (value: number) => Math.max(0, value);
const maximumGross = 1_000_000_000;

export function supportsPayroll(code: string): code is ProvinceCode {
  return code !== 'Federal' && Object.hasOwn(rules[2026].tax, code);
}

function tax(schedule: Schedule, income: number, credits: number) {
  let bracket = schedule[0];
  for (const row of schedule) if (income > row[0]) bracket = row;
  return positive(income * bracket[1] - bracket[2] - credits * schedule[0][1]);
}

function ontarioTax(base: number, income: number, [reduction, first, second]: AnnualRules['ontario']) {
  const surtax = 0.2 * positive(base - first) + 0.36 * positive(base - second);
  const total = base + surtax;
  const premium = Math.min(300, 0.06 * positive(income - 20000))
    + Math.min(150, 0.06 * positive(income - 36000))
    + Math.min(150, 0.25 * positive(income - 48000))
    + Math.min(150, 0.25 * positive(income - 72000))
    + Math.min(150, 0.25 * positive(income - 200000));
  return positive(total - positive(2 * reduction - total)) + premium;
}

/** Annualized regular employment, basic personal claims only. */
export function payroll(gross: number, code: ProvinceCode, year: TaxYear) {
  const r = rules[year];
  if (!Object.hasOwn(rules, year) || !supportsPayroll(code) || !Number.isFinite(gross) || gross < 0 || gross > maximumGross) return null;
  const quebec = code === 'QC';
  const contributory = positive(Math.min(gross, r.pensionLimit) - 3500);
  const base = cents(contributory * (quebec ? 0.053 : r.cppBase));
  const additional = cents(contributory * 0.01) + cents(positive(Math.min(gross, r.secondLimit) - r.pensionLimit) * 0.04);
  const pension = cents(base + additional);
  const insurance = cents(Math.min(gross, r.eiLimit) * (quebec ? r.qcEi : r.ei));
  const parental = quebec ? cents(Math.min(gross, r.parentalLimit) * 0.0043) : 0;
  const taxable = gross - additional;
  const start = r.tax.Federal[3][0];
  const end = r.tax.Federal[4][0];
  const basic = cents(r.federalMax - (r.federalMax - r.federalMin) * Math.min(1, positive(taxable - start) / (end - start)));
  const credits = base + insurance + parental;
  const employment = Math.min(gross, r.employment);
  const federal = cents(tax(r.tax.Federal, taxable, basic + credits + employment) * (quebec ? 0.835 : 1));

  const personal = code === 'YT' ? basic + employment
    : code === 'MB' ? cents(15780 * positive(1 - positive(taxable - 200000) / 200000))
    : r.basic[code];
  let local = quebec
    ? tax(r.tax.QC, taxable - Math.min(gross * 0.06, r.workersDeduction), personal)
    : tax(r.tax[code], taxable, personal + credits);
  if (code === 'ON') local = ontarioTax(local, taxable, r.ontario);
  if (code === 'BC' && taxable <= 44952) local = positive(local - positive(690 - 0.0356 * positive(taxable - 25570)));
  const provincial = cents(local);
  // Full-year local workers pay on gross wages, even below Nunavut’s visiting-worker threshold.
  const payrollTax = code === 'NT' || code === 'NU' ? cents(gross * 0.02) : 0;
  const annual = cents(gross - pension - insurance - parental - federal - provincial - payrollTax);
  return { annual, monthly: cents(annual / 12), pension, insurance, parental, federal, provincial, payrollTax };
}

/** Find a whole-dollar salary covering average recurring costs for one earner. */
export function requiredGross(monthly: number, code: ProvinceCode, year: TaxYear) {
  if (!Number.isFinite(monthly) || monthly < 0) return null;
  let low = 0, high = maximumGross;
  const covers = (gross: number) => (payroll(gross, code, year)?.annual ?? -1) >= cents(monthly * 12);
  if (!covers(high)) return null;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (covers(mid)) high = mid;
    else low = mid + 1;
  }
  // Rounded CRA bracket constants can briefly lower net pay at a threshold.
  // Check the preceding whole dollars for an earlier qualifying salary.
  for (let gross = Math.max(0, high - 10); gross < high; gross++) {
    if (covers(gross)) return gross;
  }
  return high;
}
