import turnover from '../data/budget-turnover.json';
import type { RentInfo, UnitType } from '../components/budget/scenario';
import { rentArea } from '../components/budget/scenario';
import { formatDate, formatPeriod } from '../lib/format';

export const reviewDate = 'December 15, 2026';

// Monthly rental assumptions only available on request. Do not add these to
// the listings or CMHC apartment survey cohorts.
export function northernRent(id: string | null, unit: UnitType) {
  if (id === 'whitehorse' && unit !== 'Room' && unit !== '3 bedroom+') {
    const medians = { Studio: 1356, '1 bedroom': 1332, '2 bedroom': 1728 };
    return { value: medians[unit], source: 'Yukon Rent Survey, April 2026, page 3',
      url: 'https://yukon.ca/sites/default/files/fin-yukon-rent-survey-april-2026.pdf#page=3',
      note: 'Whitehorse median across all surveyed building types. Utilities may be included.' };
  }
  if (id === 'iqaluit' && (unit === '1 bedroom' || unit === '2 bedroom')) {
    const threshold = unit === '1 bedroom' ? 107000 : 121000;
    return { value: threshold * 0.30 / 12, source: 'CMHC Northern Housing Report, table 2',
      url: 'https://www.cmhc-schl.gc.ca/professionals/housing-markets-data-and-research/market-reports/housing-market/northern-housing-report',
      note: 'Iqaluit estimate inferred from the 2025 private-market income threshold × 30% ÷ 12. The supply of vacant homes was extremely limited.' };
  }
  return null;
}

export function moveInRent(id: string | null, info: RentInfo) {
  const northern = northernRent(id, info.unit);
  if (!info.sourced && northern) return { ...northern, checked: reviewDate };
  const stock = info.basis === 'cmhc' ? info.sourced : info.reference;
  if (!stock || stock.period !== turnover.period || stock.sourceId !== 'cmhc-rms-' + turnover.period.slice(0, 4)
      || info.unit === 'Room' || !stock.geo.dguid || stock.placeId !== id) return null;
  const area = turnover.byArea[stock.geo.dguid as keyof typeof turnover.byArea];
  const cell = area?.[info.unit];
  if (cell?.value == null) return null;
  return {
    value: cell.value, url: turnover.url, source: 'CMHC table 6.0 (XLSX)', checked: formatDate(turnover.retrieved),
    note: `${rentArea(stock)} · ${formatPeriod(turnover.period)}. Average in surveyed apartments where tenants changed in the previous 12 months.`
      + (cell.quality === 'd' ? ' Poor reliability. Use with caution.' : ''),
  };
}

export const fares: Record<string, { name: string; amount: number; note: string; url: string }> = {
  toronto: { name: 'TTC', amount: 155.10, note: 'Adult monthly cap at 47 eligible fares of $3.30 paid with the same card.',
    url: 'https://www.ttc.ca/Fares-and-passes' },
  calgary: { name: 'Calgary Transit', amount: 126, note: 'Adult monthly pass. $131 from January 1, 2027.',
    url: 'https://www.calgarytransit.com/content/transit/en/home/fares---passes.html' },
  vancouver: { name: 'TransLink', amount: 117.20, note: 'Adult one-zone monthly pass. Check the zones for your journey.',
    url: 'https://www.translink.ca/transit-fares/pricing-and-fare-zones' },
  halifax: { name: 'Halifax Transit', amount: 90, note: 'Adult conventional monthly pass. $97.50 from December 21, 2026.',
    url: 'https://www.halifax.ca/transportation/halifax-transit/fares-tickets-passes' },
  winnipeg: { name: 'Winnipeg Transit', amount: 119.35, note: 'Full fare monthly e-pass.',
    url: 'https://www.winnipeg.ca/services-programs/transportation-roads-parking/transit/fares' },
  edmonton: { name: 'Edmonton Transit', amount: 102, note: 'Adult Arc card monthly cap on ETS.',
    url: 'https://www.edmonton.ca/ets/fares-passes' },
};

export function powerExample(id: string, province: string) {
  if (id === 'toronto') return { name: 'Toronto Hydro', note: 'Winter tiered energy only, 11.2¢/kWh for the first 1,000 kWh per month and 13.2¢ above. Delivery, other charges and rebates are separate.',
    estimate: (kwh: number) => Math.min(kwh, 1000) * 0.112 + Math.max(0, kwh - 1000) * 0.132,
    url: 'https://www.torontohydro.com/for-home/rates' };
  if (province === 'BC') return { name: 'BC Hydro', note: 'Flat plan, 12.70¢/kWh plus 25¢ per day for 30 days, before other charges.',
    estimate: (kwh: number) => 7.50 + 0.127 * kwh,
    url: 'https://www.bchydro.com/accounts-billing/rates-energy-use/electricity-rates/residential-rates/flat.html' };
  if (province === 'MB') return { name: 'Manitoba Hydro', note: 'Standard residential service up to 200 A, outside the Diesel zone. $9.84 per month plus 9.970¢/kWh.',
    estimate: (kwh: number) => 9.84 + 0.0997 * kwh,
    url: 'https://www.hydro.mb.ca/account/rates/residential/' };
  return null;
}

export function drivingCost(km: number, litresPer100: number, pricePerLitre: number, extras: number) {
  return Math.round((km * litresPer100 * pricePerLitre / 100 + extras) * 100) / 100;
}
