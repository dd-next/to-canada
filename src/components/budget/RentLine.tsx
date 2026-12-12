import { formatCAD, formatPeriod } from '../../lib/format';
import { Badge, ProvenanceBadges } from '../ui/Badge';
import { SourceNote } from '../ui/SourceNote';
import { NumberField } from './NumberField';
import { rentArea, rentLabel, type RentBasis, type RentInfo } from './scenario';

interface Props {
  info: RentInfo;
  placeName: string | null;
  onChange: (v: number | null) => void;
  onReset: () => void;
  onBasis: (value: RentBasis) => void;
}

export function RentLine({ info, placeName, onChange, onReset, onBasis }: Props) {
  const { sourced, reference, overridden, basis } = info;
  const alternative = basis === 'cmhc' ? 'asking' : 'cmhc';
  return (
    <div className="rent-line">
      <NumberField
        key={basis + info.unit + placeName}
        required
        label={`Rent per month (${info.unit.toLowerCase()})`}
        value={info.value}
        onChange={onChange}
        placeholder={sourced ? undefined : 'Enter your expected rent'}
        badge={overridden ? <Badge variant="user" /> : sourced ? <ProvenanceBadges obs={sourced} showSourced /> : <Badge variant="missing">Required</Badge>}
      />
      {sourced ? (
        <div className="rent-line__meta">
          <p>
            {rentLabel[basis]} · {rentArea(sourced)} · {formatPeriod(sourced.period)} · {formatCAD(sourced.value)}.
            {' '}{basis === 'cmhc' ? 'Existing leases are included. Check listings before planning a move.' : 'Signed leases may differ from advertised prices.'}
          </p>
          <SourceNote sourceId={sourced.sourceId} period={sourced.period} />
        </div>
      ) : (
        <div className="rent-line__missing" role="note">
          <p><strong>{rentLabel[basis]} unavailable{placeName && ' for ' + placeName}.</strong> {info.missingWhy}</p>
          {!overridden && placeName && <p>Enter a monthly rent to complete this part of the budget.</p>}
        </div>
      )}
      {overridden && (
        <p className="rent-line__meta">
          Your rent applies to this place, unit and rent source.{' '}
          <button type="button" className="linkbtn" onClick={onReset}>
            {sourced ? 'Reset to sourced rent' : 'Clear my rent'}
          </button>
        </p>
      )}
      {reference && !overridden && (
        <div className="rent-line__ref">
          <p>
            For reference · {rentLabel[alternative]} · {rentArea(reference)} · {formatPeriod(reference.period)} ·{' '}
            <strong className="num">{formatCAD(reference.value)}</strong>. <ProvenanceBadges obs={reference} />
          </p>
          <p>{alternative === 'cmhc' ? 'This survey includes long-term tenants.' : 'Online listings reflect homes advertised for rent.'}{' '}
            <button type="button" className="linkbtn" onClick={() => onBasis(alternative)}>
              Switch to {alternative === 'cmhc' ? 'CMHC survey' : 'listings'}
            </button>
          </p>
        </div>
      )}
    </div>
  );
}
