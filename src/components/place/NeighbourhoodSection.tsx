import { useCore } from '../../data/core';
import { MissingValue } from '../ui/EmptyState';
import { ButtonLink } from '../ui/Button';

export function NeighbourhoodSection({ placeId, name }: { placeId: string; name: string }) {
  const { manifest } = useCore();
  const available = !!manifest.files[`neighbourhoods/${placeId}.json`];
  if (!available) return <MissingValue label="No neighbourhood profiles" reason={`This snapshot has no neighbourhood breakdown for ${name}.`} />;
  return (
    <div className="ppanel">
      <h3 className="h3">Find your corner of {name}.</h3>
      <p className="psec__dek">Explore local households, housing and transport. Open a neighbourhood for its available data and local context.</p>
      <p className="ppanel__note">Neighbourhood coverage has its own geographic boundaries and source dates, shown on each profile.</p>
      <ButtonLink to={`/place/${placeId}/neighbourhoods`} variant="primary" icon="map">Explore neighbourhoods</ButtonLink>
    </div>
  );
}
