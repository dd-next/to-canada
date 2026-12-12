import { SegmentedControl } from '../ui/SegmentedControl';
import type { RentBasis, UnitType } from './scenario';

interface Props {
  basis: RentBasis;
  unit: UnitType;
  onChange: (basis: RentBasis) => void;
}

export function RentBasisControl({ basis, unit, onChange }: Props) {
  return (
    <div className="field rent-basis">
      <span className="field__label label">Rent used in budget</span>
      <SegmentedControl<RentBasis> block label="Rent used in budget" value={basis} onChange={onChange}
        options={[{ value: 'asking', label: 'Listings' }, { value: 'cmhc', label: 'CMHC survey' }]} />
      <p className="field__hint">
        {unit === 'Room'
          ? 'CMHC does not report rooms. Use Listings for a room, choose an apartment or enter your own rent.'
          : basis === 'asking'
            ? 'Statistics Canada tracks advertised rents. For more places, try the CMHC apartment survey.'
            : 'CMHC averages include existing tenants in rental buildings with at least three apartments. A new lease may cost more.'}
      </p>
    </div>
  );
}
