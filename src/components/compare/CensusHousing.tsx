import municipal from '../../data/municipal-housing.json';
import principal from '../../data/principal-housing.json';
import type { Place } from '../../types/contract';
import { formatCAD } from '../../lib/format';

type CensusRecord = (typeof municipal.byCsd)[keyof typeof municipal.byCsd];
const counts: Record<string, CensusRecord> = { ...municipal.byCsd, ...principal.byCsd };
const measures = [
  ['renterMedian', 'Renters · median monthly cost'],
  ['ownerMedian', 'Owners · median monthly cost'],
  ['renterPercent', 'Renters spending 30% or more of income'],
  ['ownerPercent', 'Owners spending 30% or more of income'],
] as const;

export function CensusHousing({ places }: { places: Place[] }) {
  const columns = places.map(place => {
    const area = place.geo.principalCsd;
    return { id: place.id, area, record: area && counts[area.id] };
  });
  const dates = [...new Set([...municipal.retrieved, ...principal.retrieved])].sort();
  return (
    <tbody>
      <tr className="cmp__group"><th colSpan={places.length + 1}>2021 Census · municipal shelter costs · all unit sizes</th></tr>
      <tr>
        <th scope="row" className="cmp__rowhead">
          <span className="cmp__rowtitle">Statistics Canada</span>
          <span className="cmp__rowsub">Principal census subdivision</span>
        </th>
        {columns.map(({ id, area, record }) => (
          <td key={id} className="cmp__cell">
            {area && record ? <>
              <a className="link" href={'https://www12.statcan.gc.ca/census-recensement/2021/dp-pd/prof/details/page.cfm?Lang=E&DGUIDlist=2021A0005' + area.id}>{area.name}</a>
              <div className="cmp__sub">CSD {area.id} · Long-form non-response {record.nonResponsePercent.toFixed(1)}%</div>
              {record.nonResponsePercent >= 20 && <strong className="cmp__caution">High non-response. Use caution.</strong>}
            </> : 'Unavailable'}
          </td>
        ))}
      </tr>
      {measures.map(([key, title]) => (
        <tr key={key}>
          <th scope="row" className="cmp__rowhead"><span className="cmp__rowtitle">{title}</span></th>
          {columns.map(({ id, record }) => (
            <td key={id} className="cmp__cell">
              <span className="cmp__val num">{!record ? 'Unavailable' : key.endsWith('Median')
                ? formatCAD(record[key]) : record[key].toFixed(1) + '%'}</span>
            </td>
          ))}
        </tr>
      ))}
      <tr>
        <td colSpan={places.length + 1} className="cmp__nodata">
          These historical payments include utilities, subsidized rentals and mortgage-free homes.
          Shares compare 2021 shelter costs with positive before-tax household income in 2020.
          The 25% sample excludes farms and reserves. Budget uses separate move-in assumptions.
          Released {municipal.released} · Retrieved {dates.join(', ')}.
        </td>
      </tr>
    </tbody>
  );
}
