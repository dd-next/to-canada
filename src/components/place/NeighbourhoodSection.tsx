import tractCities from '../../data/tract-cities.json';
import { useCore } from '../../data/core';
import { MissingValue } from '../ui/EmptyState';
import { ButtonLink } from '../ui/Button';

export function NeighbourhoodSection({ placeId, name }: { placeId: string; name: string }) {
  const { manifest } = useCore();
  const available = !!manifest.files[`neighbourhoods/${placeId}.json`];
  if (!available) return <MissingValue label="No neighbourhood profiles" reason={`This snapshot has no neighbourhood breakdown for ${name}.`} />;
  const local = tractCities.filter(c => c.parent === placeId && manifest.files[`neighbourhoods/${c.id}.json`]);
  const showMain = !local.some(c => c.id === placeId);
  return (
    <div className="ppanel">
      <h3 className="h3">Find your corner of {name}.</h3>
      <p className="psec__dek">{local.length ? 'Compare transit, groceries, schools and home internet by census tract. Search using the first three characters of a postal code.' : 'Explore local households, housing and transport. Open a neighbourhood for its available data and local context.'}</p>
      <p className="ppanel__note">Neighbourhood coverage has its own geographic boundaries and source dates, shown on each profile.</p>
      <div className="cluster">
        {showMain && <ButtonLink to={`/place/${placeId}/neighbourhoods`} variant="primary" icon="map">Explore {local.length ? name : 'neighbourhoods'}</ButtonLink>}
        {local.map(city => <ButtonLink key={city.id} to={`/place/${city.id}/neighbourhoods`}
          variant={city.id === placeId ? 'primary' : 'outline'} icon="map">Explore {city.name}</ButtonLink>)}
      </div>
    </div>
  );
}
