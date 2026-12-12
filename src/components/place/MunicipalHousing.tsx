import housing from '../../data/municipal-housing.json';
import type { Place } from '../../types/contract';

const records: Record<string, (typeof housing.byCsd)[keyof typeof housing.byCsd]> = housing.byCsd;
const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });

export function MunicipalHousing({ place }: { place: Place }) {
  const code = place.geo.principalCsd?.id;
  const record = code && records[code];
  if (!record) return null;
  const source = 'https://www12.statcan.gc.ca/census-recensement/2021/dp-pd/prof/details/page.cfm?Lang=E&DGUIDlist=2021A0005' + code;
  const csv = `https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/data/STC_CP,DF_CSD,1.3/A5.2021A0005${code}.1.1470+1472+1478+1480.1?format=csv`;
  return (
    <section className="psec" id="housing" aria-labelledby="housing-h">
      <header className="psec__head">
        <div className="psec__titles">
          <h2 className="psec__title" id="housing-h">Housing costs in the 2021 Census</h2>
          <p className="psec__dek">
            Households in {place.name} reported what they paid for their homes. For a move today, check current asking rents and which utilities the lease covers.
          </p>
        </div>
      </header>
      <div className="ppanel">
        <p className="ppanel__text">
          The long-form non-response rate was {record.nonResponsePercent.toFixed(1)}%.
          {record.nonResponsePercent >= 20 && <strong> Use caution. High non-response can make these estimates less representative.</strong>}
        </p>
        <div className="pstats pstats--2">
          {(['renter', 'owner'] as const).map(group => (
            <div key={group}>
              <h3 className="ppanel__title">{group === 'renter' ? 'Renters' : 'Owners'}</h3>
              <p className="ppanel__text">
                Median monthly shelter cost of <strong>{money.format(record[`${group}Median`])} CAD</strong>.
                {' '}<strong>{record[`${group}Percent`].toFixed(1)}%</strong> spent at least 30% of household income on shelter.
              </p>
            </div>
          ))}
        </div>
        <p className="ppanel__text">
          Costs include utilities and municipal services where applicable, plus rent for tenants or mortgage payments, property taxes and condo fees for owners. The figures include subsidized rentals and homes without mortgages.
        </p>
        <p className="ppanel__note">
          The 25% sample covers private households outside farms and reserves. Spending shares compare 2021 costs with positive before-tax household income in 2020. Estimates for small groups can be imprecise.
        </p>
        <p className="ppanel__note">
          <a href={source}>Statistics Canada · {place.name} Census Profile</a> · <a href={csv}>Housing data (CSV)</a> · Released {housing.released} · Retrieved {housing.retrieved.join(', ')}
        </p>
      </div>
    </section>
  );
}
