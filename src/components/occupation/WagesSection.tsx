import type { Occupation, Place, WageTable } from '../../types/contract';
import type { Loadable } from '../../data/useJSON';
import { formatValue } from '../../lib/format';
import { lookupWage } from '../../lib/layers';
import { Badge } from '../ui/Badge';
import { MissingValue } from '../ui/EmptyState';
import { SourceNote } from '../ui/SourceNote';
import { Stat } from '../ui/Stat';
import { geoName, noWageReason, wagePeriod } from '../place/data';

export interface WagesSectionProps {
  occupation: Occupation;
  place: Place | null;
  wages: Loadable<WageTable>;
}

/**
 * Job Bank wages of people employed in the occupation. These are gross wages of employed workers,
 * not what employers advertise.
 */
export function WagesSection({ occupation, place, wages }: WagesSectionProps) {
  if (wages.error) return <MissingValue label="Wages could not be loaded" reason={wages.error.message} />;
  const table = wages.data;
  if (!table) return <p className="app-status" role="status">Loading wages…</p>;
  if (!place)
    return (
      <div className="ppanel ppanel--quiet">
        <p className="ppanel__text">Choose a place above to see the low, median and high wage for {occupation.title.toLowerCase()} in its economic region.</p>
      </div>
    );
  const cell = lookupWage(table, occupation.noc, place);
  const annual = cell?.annual ?? false;
  const unit = annual ? 'CAD_year' : 'CAD_hour';
  const ca = table.byNoc[occupation.noc]?.CA;
  return (
    <div className="ppanel occ-wages">
      <Stat
        size="lg"
        label={`Median ${annual ? 'annual' : 'hourly'} wage · ${cell ? (cell.fallback === 'province' ? `${geoName(cell.geo.name)} (province-wide)` : `${geoName(cell.geo.name)} economic region`) : place.name}`}
        value={cell?.median ?? null}
        unit={unit}
        period={cell?.referencePeriod ?? 'Not recorded'}
        periodType="period"
        qualifier={cell ? (cell.fallback === 'province' ? `Province-wide value (${geoName(cell.geo.name)}) — no economic-region wage in this snapshot` : `Economic region: ${geoName(cell.geo.name)}`) : null}
        flags={cell ? [cell.fallback === 'province' ? 'provincial_value' : 'regional_value'] : ['not_available']}
        missingReason={cell ? null : noWageReason(place)}
      >
        <p className="pwage__basis">
          <Badge variant="neutral">{annual ? 'Annual wage' : 'Hourly wage'}</Badge> Gross wages of people employed in this occupation, before tax — not advertised pay.
        </p>
      </Stat>
      {cell && (
        <dl className="occ-wages__range">
          <div>
            <dt className="label">Low</dt>
            <dd className="num">{formatValue(cell.low, unit)}</dd>
          </div>
          <div>
            <dt className="label">Median</dt>
            <dd className="num">{formatValue(cell.median, unit)}</dd>
          </div>
          <div>
            <dt className="label">High</dt>
            <dd className="num">{formatValue(cell.high, unit)}</dd>
          </div>
        </dl>
      )}
      {cell && ca && ca[1] !== null && (ca[3] === 1) === annual && (
        <p className="ppanel__note">
          For comparison, the Canada-wide median is {formatValue(ca[1], unit)} ({wagePeriod(table.metadata?.[occupation.noc]?.CA ?? null)}).
        </p>
      )}
      {cell && <p className="ppanel__note">Reference period {wagePeriod(cell)} · method: {cell.methodology ?? 'not recorded'}. The low value is often a minimum-wage floor.</p>}
      <SourceNote sourceId={table.sourceId} period={cell?.referencePeriod ?? null} periodType="period" />
    </div>
  );
}
