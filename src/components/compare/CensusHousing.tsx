import { useState } from 'react';
import {
  affordabilityFor, afterHousing, householdLabels, households, housingId, incomeId,
  renterId, renterShare, typeId, type Affordability, type Household,
} from '../../data/affordability';
import type { Place } from '../../types/contract';
import { formatCAD, formatPercent } from '../../lib/format';
import { Select } from '../ui/Select';
import { SourceNote } from '../ui/SourceNote';

const pair = ([gross, net]: (number | null)[]) => formatCAD(gross) + ' / ' + formatCAD(net);

export function CensusHousing({ places }: { places: Place[] }) {
  const [group, setGroup] = useState<Household>('household');
  const columns = places.map(place => ({ id: place.id, record: affordabilityFor(place) }));
  const measures: [string, (r: Affordability) => string][] = [
    ['Renters · median monthly cost', r => formatCAD(r.renterMedian)],
    ['Owners · median monthly cost', r => formatCAD(r.ownerMedian)],
    ['Core housing need · renters / owners', r => formatPercent(r.renterNeed) + ' / ' + formatPercent(r.ownerNeed)],
    ['Median owner-estimated value ÷ 2020 median before-tax household income', r => r.valueToIncome == null ? '—' : r.valueToIncome.toFixed(1) + '×'],
    ['Individual recipients aged 15+ · 2020 median before / after tax', r => pair(r.individual)],
    ['Economic families · 2020 median before / after tax', r => pair(r.family)],
  ];
  const selected: [string, (r: Affordability) => string][] = [
    ['2020 annual median before / after tax', r => pair(r[group])],
    ['Monthly income after renter shelter costs · calculation', r => formatCAD(afterHousing(r[group][1], r.renterMedian))],
  ];
  if (group === 'couple' || group === 'children' || group === 'oneParent') {
    selected.push(['Renters spending 30% or more · calculated share', r => formatPercent(renterShare(r.renters[group])?.percent)]);
  }
  const rows = (items: typeof measures) => items.map(([title, format]) => (
    <tr key={title}>
      <th scope="row" className="cmp__rowhead"><span className="cmp__rowtitle">{title}</span></th>
      {columns.map(({ id, record }) => (
        <td key={id} className="cmp__cell">
          <span className="cmp__val num">{record ? format(record) : 'Unavailable'}</span>
        </td>
      ))}
    </tr>
  ));
  return (
    <tbody>
      <tr className="cmp__group"><th colSpan={places.length + 1}>2021 Census · municipal shelter costs · all unit sizes</th></tr>
      <tr>
        <th scope="row" className="cmp__rowhead">
          <span className="cmp__rowtitle">Statistics Canada</span>
          <span className="cmp__rowsub">Principal census subdivision</span>
        </th>
        {columns.map(({ id, record }) => (
          <td key={id} className="cmp__cell">
            {record ? <>
              <a className="link" href={'https://www12.statcan.gc.ca/census-recensement/2021/dp-pd/prof/details/page.cfm?Lang=E&DGUIDlist=' + record.csd.dguid}>{record.csd.name}</a>
              <div className="cmp__sub">CSD {record.csd.id} · Long-form non-response {formatPercent(record.nonResponsePercent)} · Short form {formatPercent(record.shortNonResponse)}</div>
              {Math.max(record.shortNonResponse, record.nonResponsePercent) >= 20 && <strong className="cmp__caution">High non-response. Use caution.</strong>}
            </> : 'Unavailable'}
          </td>
        ))}
      </tr>
      {rows(measures)}
      <tr>
        <td colSpan={places.length + 1}>
          <Select className="cmp__census-control" size="sm" label="Household for the next rows" value={group} onChange={v => setGroup(v as Household)}
            options={households.map(value => ({ value, label: householdLabels[value] }))} />
        </td>
      </tr>
      {rows(selected)}
      <tr>
        <td colSpan={places.length + 1} className="cmp__nodata">
          <div className="cmp__census-note">
          The illustration uses 2020 median after-tax income across tenures ÷ 12 less 2021 median renter shelter costs across unit sizes, including utilities and subsidized rentals.
          This differs from an observed balance or a current lease. The family types exclude additional people.
          Their renter shares use rounded counts for the two spending groups, which can distort small samples.
          A dash means unavailable or withheld. See Housing below for the official rates across all household types.
          <SourceNote sourceId={[incomeId, typeId, housingId, renterId]} />
          </div>
        </td>
      </tr>
    </tbody>
  );
}
