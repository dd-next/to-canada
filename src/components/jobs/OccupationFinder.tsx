import { useNavigate } from 'react-router-dom';
import type { Occupation } from '../../types/contract';
import { occupationProfilePath } from '../../lib/occupationLinks';
import { Combobox, type ComboOption } from '../ui/Combobox';
import { useOccupationSearch } from '../explore/ProfessionPicker';

export interface OccupationFinderProps {
  occupations: Occupation[] | undefined;
  loading?: boolean;
  error?: Error;
  /** Keep this place selected on the profile. */
  placeId?: string | null;
  /** Set these to select an occupation within the current page. */
  selectedNoc?: string | null;
  onChange?: (noc: string | null) => void;
  hint?: string;
  label?: string;
  id?: string;
}

/** Type-ahead over every NOC 2021 occupation; choosing one opens its profile. */
export function OccupationFinder({ occupations, loading, error, placeId, selectedNoc, onChange, hint, label = 'Explore an occupation', id }: OccupationFinderProps) {
  const navigate = useNavigate();
  const search = useOccupationSearch(occupations);
  const count = occupations?.length;
  const current = selectedNoc ? occupations?.find(o => o.noc === selectedNoc) : undefined;
  return (
    <Combobox
      id={id}
      label={label}
      placeholder={error ? 'Occupation list unavailable' : count ? `Search ${count} occupations or a NOC code` : 'Loading occupations…'}
      search={search}
      selected={current ? { key: current.noc, label: current.title, item: current } : null}
      onSelect={(option: ComboOption<Occupation> | null) => {
        if (onChange) onChange(option?.key ?? null);
        else if (option) navigate(occupationProfilePath(option.key, placeId));
      }}
      clearOnSelect={!onChange}
      disabled={!!error || !occupations}
      loading={loading}
      icon="briefcase"
      maxResults={40}
      emptyMessage={(q) => <>No occupation matches “{q}”. Try a broader word (e.g. “engineer”) or a five-digit NOC code.</>}
      hint={error ? `Could not load occupations (${error.message}).` : hint ?? 'See the employment outlook and pay for a profession in each place.'}
    />
  );
}
