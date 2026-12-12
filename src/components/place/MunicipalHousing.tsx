import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  affordabilityFor, affordabilityInsightId, afterHousing, burdenScope, householdLabels, households,
  housingId, incomeId, needScope, renterGroups, renterId, renterLabels, renterShare, typeId,
  type Affordability, type Household,
} from '../../data/affordability';
import { formatCAD, formatNumber, formatPercent } from '../../lib/format';
import type { Place } from '../../types/contract';
import { Badge } from '../ui/Badge';
import { Disclosure } from '../ui/Disclosure';
import { Select } from '../ui/Select';
import { SourceNote } from '../ui/SourceNote';
import './MunicipalHousing.css';

function IncomeTable({ row }: { row: Affordability }) {
  return (
    <table className="census-table">
      <caption>Annual median income in 2020 · CAD</caption>
      <thead><tr><th scope="col">Group</th><th scope="col">Before tax</th><th scope="col">After tax</th></tr></thead>
      <tbody>
        {([...households, 'individual', 'family'] as const).map(key => (
          <tr key={key}>
            <th scope="row">{key === 'individual' ? 'Individual recipient, 15+' : key === 'family' ? 'Economic family' : householdLabels[key]}</th>
            {row[key].map((value, i) => <td key={i}>{value == null ? 'Withheld' : formatCAD(value)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RenterTypes({ row }: { row: Affordability }) {
  return (
    <Disclosure summary="Renters spending 30% or more, by household type">
      <table className="census-table">
        <caption>Calculated shares · 2021 Census</caption>
        <thead><tr><th scope="col">Household</th><th scope="col">At least 30% / total</th><th scope="col">Share</th></tr></thead>
        <tbody>
          {renterGroups.map(key => {
            const group = renterShare(row.renters[key]);
            return (
              <tr key={key}>
                <th scope="row">{renterLabels[key]}</th>
                <td>{group ? formatNumber(group.atLeast) + ' / ' + formatNumber(group.total) : '—'}</td>
                <td>{group ? formatPercent(group.percent) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="ppanel__note">
        The first three groups live without additional people. The last includes people living alone and unrelated housemates.
        Each share divides the count at or above 30% by both spending groups combined, excluding inapplicable cases.
        Statistics Canada rounds counts to multiples of five. Small groups can give misleading percentages, including zero.
        A dash means counts are missing or the rounded total is zero.
      </p>
      <SourceNote sourceId={renterId} />
    </Disclosure>
  );
}

function ShelterExample({ row }: { row: Affordability }) {
  const [group, setGroup] = useState<Household>('household');
  const net = row[group][1];
  return (
    <div className="census-example">
      <h4 className="ppanel__title">What might remain after shelter?</h4>
      <Select label="Household for the example" value={group} onChange={v => setGroup(v as Household)}
        options={households.map(value => ({ value, label: householdLabels[value] }))} />
      <p className="ppanel__text" aria-live="polite">
        {net == null ? 'The median after-tax income is withheld for this group.' : <>
          At <strong>{formatCAD(net)}</strong> after tax in 2020, subtracting the 2021 median monthly shelter cost
          leaves <strong>{formatCAD(afterHousing(net, row.renterMedian))}</strong> per month for a renter
          or <strong>{formatCAD(afterHousing(net, row.ownerMedian))}</strong> for an owner.
        </>}
      </p>
      <p className="ppanel__note">
        Illustration only. Annual median income for the selected household type across all tenures ÷ 12, less a separate median cost across all unit sizes.
        Actual balances and today’s rents may differ.
      </p>
    </div>
  );
}

/** Both metropolitan and municipal profiles use the principal municipality here. */
export function MunicipalHousing({ place }: { place: Place }) {
  const row = affordabilityFor(place);
  if (!row) return null;
  const { csd, nonResponsePercent, shortNonResponse, valueToIncome } = row;
  const profile = 'https://www12.statcan.gc.ca/census-recensement/2021/dp-pd/prof/details/page.cfm?Lang=E&DGUIDlist=' + csd.dguid;
  const csv = 'https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/data/STC_CP,DF_CSD,1.3/A5.' + csd.dguid + '.1.1453+1466.4?format=csv';
  return (
    <section className="ppanel census-housing" id="affordability" aria-labelledby="census-housing-h">
      {place.geo.cma && place.geo.cma.level !== 'csd' && <Badge variant="neutral">Municipality only · {csd.name}</Badge>}
      <h3 className="ppanel__title" id="census-housing-h">Household income and housing affordability</h3>
      <p className="ppanel__text">
        <strong>{csd.name} · CSD {csd.id}</strong> · 2021 municipal boundaries.
        In the 2021 Census, <strong>{formatPercent(row.burden)}</strong> of eligible households spent at least 30% of income on shelter.
        {' '}<strong>{formatPercent(row.need)}</strong> of assessed households were in core housing need.
      </p>
      <p className="ppanel__note">
        {burdenScope} Non-response was {formatPercent(shortNonResponse)} on the short form and {formatPercent(nonResponsePercent)} on the long form.
        {Math.max(nonResponsePercent, shortNonResponse) >= 20 && <strong> Use caution. High non-response can make results less representative.</strong>}
      </p>
      <div className="census-housing__grid">
        <div>
          <IncomeTable row={row} />
          <p className="ppanel__note">
            Household income includes transfers. The couple and one-parent rows cover one census family living without other people.
            An economic family includes two or more related people living together. Individual medians cover recipients aged 15 and over in private households.
          </p>
        </div>
        <div>
          <table className="census-table">
            <caption>Housing in 2021 · all unit sizes</caption>
            <thead><tr><th scope="col">Measure</th><th scope="col">Renters</th><th scope="col">Owners</th></tr></thead>
            <tbody>
              <tr><th scope="row">Median cost per month</th><td>{formatCAD(row.renterMedian)}</td><td>{formatCAD(row.ownerMedian)}</td></tr>
              <tr><th scope="row">Spending 30% or more</th><td>{formatPercent(row.renterPercent)}</td><td>{formatPercent(row.ownerPercent)}</td></tr>
              <tr><th scope="row">In core need</th><td>{formatPercent(row.renterNeed)}</td><td>{formatPercent(row.ownerNeed)}</td></tr>
            </tbody>
          </table>
          <p className="ppanel__note">
            Costs include utilities and municipal services where applicable, plus rent or mortgage payments, property taxes and condo fees.
            Mortgage-free homes are included. Subsidized rentals accounted for {formatPercent(row.subsidized)} of tenant households.
          </p>
          <p className="ppanel__text">
            The median owner-estimated dwelling value was <strong>{formatCAD(row.homeValue)}</strong>.
            {valueToIncome != null && <> That works out to <strong>{valueToIncome.toFixed(1)} times</strong> the 2020 median before-tax income of all households.</>}
          </p>
          <p className="ppanel__note">This calculation uses owners’ estimated values. Sale prices and borrowing costs can differ.</p>
          <Disclosure summary="How core housing need is measured">
            <p className="ppanel__note">{needScope} The test uses the median rent for an acceptable alternative.
              Non-family households with a maintainer aged 15–29 attending school count as outside core need.</p>
          </Disclosure>
        </div>
      </div>
      <RenterTypes row={row} />
      <ShelterExample row={row} />
      <p className="ppanel__note">
        <Link to={'/?metric=shelter_cost_burden&place=' + place.id}>Map shelter costs as a share of income</Link> ·{' '}
        <Link to={'/insights/' + affordabilityInsightId}>Compare income after housing</Link> ·{' '}
        <Link to={'/budget?place=' + place.id}>Plan with your own income</Link>
      </p>
      <p className="ppanel__note"><a href={profile}>Statistics Canada · {csd.name} Census Profile</a> · <a href={csv}>Official percentages (CSV)</a></p>
      <SourceNote sourceId={[incomeId, housingId, typeId]} />
    </section>
  );
}
