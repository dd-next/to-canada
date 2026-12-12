import { Link, useSearchParams } from 'react-router-dom';
import type { Neighbourhood, NeighbourhoodBundle } from '../../types/neighbourhoods';
import { SourceLink } from './SourceLink';
import { Combobox } from '../ui/Combobox';
import { censusFlagged, comparisonAreas, directoryRows, format, formatDates, hasProfile, measureLabel } from './coverage';

const fields = ['areaA', 'areaB'];
const option = (n: Neighbourhood) => ({ key: n.id, label: n.name, item: n });

export function NeighbourhoodComparison({ bundle }: { bundle: NeighbourhoodBundle }) {
  const [params, setParams] = useSearchParams();
  const areas = comparisonAreas(bundle, params);
  const pair = areas.filter((n): n is Neighbourhood => !!n);
  const invalid = fields.some((key, i) => params.has(key) && !areas[i]);
  const population = bundle.definitions.population;
  const missing = bundle.neighbourhoods.filter(n => n.metrics.population?.value == null).length;

  function select(key: string, id?: string) {
    // A second choice can arrive while React is still rendering the first map update.
    const next = new URLSearchParams(window.location.search);
    if (id) next.set(key, id);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  return <section className="hood-compare" aria-labelledby="compare-areas">
    <h2 id="compare-areas">Compare two areas in {bundle.cityName}</h2>
    <p>
      {population.label} · {population.period} Census · Boundaries · {formatDates(bundle.boundaryVintage)}
      {missing > 0 && <> · Population unavailable for {missing} of {bundle.neighbourhoods.length} areas</>}
    </p>
    <div className="hood-compare__fields">
      {fields.map((key, i) => {
        const current = areas[i];
        return <Combobox key={key} label={i === 0 ? 'First area' : 'Second area'} openOnFocus
          placeholder="Search or select an area" selected={current && option(current)}
          search={q => directoryRows(bundle, q).filter(n => n !== areas[1 - i] && hasProfile(n)).map(option)}
          maxResults={bundle.neighbourhoods.length} onSelect={result => select(key, result?.key)} />;
      })}
    </div>
    {invalid && <p role="status">One or more selections are unavailable or repeated. Choose two distinct areas in this city.</p>}
    {pair.length === 2 && <>
      <p role="status">Comparing {pair[0].name} and {pair[1].name}. {population.note} Missing values are unknown. Each row shows its own reference period.</p>
      <table aria-labelledby="compare-areas">
        <thead><tr>
          <th scope="col">Measure</th>
          {pair.map(n => <th scope="col" key={n.id}>
            <Link to={`/place/${bundle.placeId}/neighbourhoods/${n.id}`}>{n.name}</Link>
            {censusFlagged(n) && <small>Census quality flag. Check the source before interpreting small differences.</small>}
          </th>)}
        </tr></thead>
        <tbody>
          {Object.entries(bundle.definitions).map(([key, def]) => <tr key={key}>
            <th scope="row">
              <SourceLink sourceId={def.sourceId}>{measureLabel(bundle, key)}</SourceLink>
              <small>{formatDates(def.period)}</small>
            </th>
            {pair.map(n => {
              const metric = n.metrics[key];
              return <td key={n.id}>
                {format(metric?.value, def)}
                {metric?.value == null && metric?.missingReason && <small>{metric.missingReason}</small>}
              </td>;
            })}
          </tr>)}
        </tbody>
      </table>
      <p>Follow a measure for its definition and source. Current asking rents are unavailable at this scale.</p>
    </>}
  </section>;
}
