import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import tractCities from '../data/tract-cities.json';
import { LocalChecks } from '../components/neighbourhoods/LocalChecks';
import { useCore } from '../data/core';
import { useJSON } from '../data/useJSON';
import { usePageTitle } from '../lib/hooks';
import { formatDate, formatPeriod } from '../lib/format';
import type { Neighbourhood, NeighbourhoodBundle } from '../types/neighbourhoods';
import { SourceLink } from '../components/neighbourhoods/SourceLink';
import { NeighbourhoodMap } from '../components/neighbourhoods/NeighbourhoodMap';
import { NeighbourhoodComparison } from '../components/neighbourhoods/NeighbourhoodComparison';
import { censusFlagged, coverageSummary, directoryRows, format, formatDates, hasProfile, mapLabel, mapLayers, measureLabel } from '../components/neighbourhoods/coverage';
import { ButtonAnchor, ButtonLink } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { ProfileSection } from '../components/place/ProfileSection';
import '../styles/place.css';
import '../styles/neighbourhoods.css';

const tractCity = (id: string) => tractCities.find(c => c.id === id);
const parent = (id: string) => tractCity(id)?.parent ?? id;
const pathFor = (city: string, id?: string) => `/place/${city}/neighbourhoods${id ? `/${id}` : ''}`;

export default function NeighbourhoodsPage() {
  const { placeId = '', neighbourhoodId } = useParams();
  const { manifest, placeById } = useCore();
  const file = `neighbourhoods/${placeId}.json`;
  const available = !!manifest.files[file];
  const { data, loading, error } = useJSON<NeighbourhoodBundle>(available ? file : null);
  // useJSON retains previous data while a new city is loading. Never show it under another city.
  const bundle = data?.placeId === placeId ? data : undefined;
  const neighbourhood = bundle?.neighbourhoods.find(n => n.id === neighbourhoodId);
  const name = neighbourhood?.name ?? tractCity(placeId)?.name ?? placeById.get(placeId)?.name;
  usePageTitle(name ? `${name} neighbourhoods` : 'Neighbourhoods');
  return <div className="page hood-page">
    <nav className="hood-breadcrumbs" aria-label="Breadcrumb">
      <Link to="/">Explore</Link><span>/</span><Link to={`/place/${parent(placeId)}`}>{placeById.get(parent(placeId))?.name ?? placeId}</Link>
      <span>/</span><Link to={pathFor(placeId)}>{parent(placeId) !== placeId ? tractCity(placeId)?.name : 'Neighbourhoods'}</Link>{neighbourhood && <><span>/</span><span>{neighbourhood.name}</span></>}
    </nav>
    {!available ? <div className="hood-status"><h1 className="h1">Neighbourhoods are not covered here yet.</h1><p>Explore the cities with available neighbourhood data.</p><CityLinks /></div>
      : error ? <div className="hood-status" role="alert"><h1 className="h1">The neighbourhood snapshot could not be loaded.</h1><p>Please reload to try again.</p></div>
        : loading || !bundle ? <p className="hood-status" role="status">Loading neighbourhoods…</p>
          : neighbourhoodId && !neighbourhood ? <div className="hood-status"><h1 className="h1">Neighbourhood not found.</h1><ButtonLink to={pathFor(placeId)}>Browse {bundle.cityName}</ButtonLink></div>
            : neighbourhood && !hasProfile(neighbourhood) ? <div className="hood-status"><h1 className="h1">{neighbourhood.name}</h1><p>This area is mapped, but profile data is unavailable in this snapshot.</p><Coverage bundle={bundle} /><ButtonLink to={pathFor(placeId)}>Browse {bundle.cityName}</ButtonLink></div>
              : neighbourhood ? <Detail key={`${placeId}/${neighbourhoodId}`} bundle={bundle} n={neighbourhood} /> : <Directory key={placeId} bundle={bundle} />}
  </div>;
}

function CityLinks() {
  const { manifest, placeById } = useCore();
  const navigate = useNavigate();
  const { placeId } = useParams();
  const label = (id: string) => tractCity(id)?.name ?? placeById.get(id)?.name ?? id;
  const cities = Object.keys(manifest.files).flatMap(file => file.match(/^neighbourhoods\/([a-z0-9-]+)\.json$/)?.[1] ?? [])
    .sort((a, b) => label(a).localeCompare(label(b)));
  return <label className="hood-field hood-city-links">City map
    <select value={placeId && cities.includes(placeId) ? placeId : ''} onChange={e => navigate(pathFor(e.target.value))}>
      <option value="" disabled>Choose a city</option>
      {cities.map(id => <option key={id} value={id}>{label(id)}</option>)}
    </select>
  </label>;
}

function Directory({ bundle }: { bundle: NeighbourhoodBundle }) {
  const areaType = bundle.areaType ?? 'neighbourhood';
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const layerOptions = mapLayers(bundle);
  const requested = params.get('layer') ?? '';
  const layer = layerOptions.includes(requested) ? requested : layerOptions[0] ?? Object.keys(bundle.definitions)[0];
  const [selected, setSelected] = useState<string>();
  const order = params.get('order');
  const local = !!bundle.definitions.carFree;
  const rows = useMemo(() => directoryRows(bundle, query, layer, order), [bundle, query, layer, order]);
  const measured = rows.filter(n => n.metrics[layer]?.value != null).length;
  const visibleIds = useMemo(() => new Set(rows.map(n => n.id)), [rows]);
  const set = (key: string, value: string) => setParams(prev => { const next = new URLSearchParams(prev); if (value) next.set(key, value); else next.delete(key); return next; }, { replace: true });
  return <>
    <header className="hood-hero">
      <div><p className="kicker">A closer look / {bundle.cityName}</p><h1>Find your corner<br />of {bundle.cityName}.</h1><p className="dek">{local ? 'Compare everyday trips, home internet and local services. Enter the first three characters of a postal code to zoom in.' : `Explore available figures on homes, households and commuting in each ${areaType}.`}</p></div>
      <div className="hood-hero__aside"><strong>{bundle.neighbourhoods.length}</strong><span>mapped areas</span><CityLinks /></div>
    </header>
    <Coverage bundle={bundle} />
    {requested && requested !== layer && <p className="hood-coverage" role="status">The requested map layer is unavailable for {bundle.cityName}. Showing {mapLabel(bundle, layer)}.</p>}
    <NeighbourhoodComparison bundle={bundle} />
    <div className="hood-explorer">
      <div className="hood-explorer__map">
        <label className="hood-field">Map layer
          <span className="hood-layer">
            <span aria-hidden="true">{mapLabel(bundle, layer)} <Icon name="chevronDown" size={16} /></span>
            <select value={layer} onChange={e => set('layer', e.target.value)}>
              {layerOptions.map(key => <option key={key} value={key}>{mapLabel(bundle, key)}</option>)}
            </select>
          </span>
        </label>
        <NeighbourhoodMap bundle={bundle} layer={layer} selected={selected && visibleIds.has(selected) ? selected : undefined} visibleIds={visibleIds} />
        <p className="hood-note">{bundle.definitions[layer].note} <SourceLink sourceId={bundle.definitions[layer].sourceId}>Source</SourceLink></p>
        {layer === 'carFree' && <p className="hood-method">Walking distances use 2021 block locations. The car-free measure counts residents with all three destinations in range. Confirm service and walking routes from your address.</p>}
        {layer === 'fires' && <p className="hood-method">Source · Natural Resources Canada, Canadian Forest Service</p>}
      </div>
      <div className="hood-directory">
        <label className="hood-field">{local ? 'Tract number or postal prefix' : `Find a ${areaType}`}
          <input type="search" value={query} onChange={e => {
            const value = e.target.value;
            const prefix = local && /^([a-z]\d[a-z])/i.exec(value.trim());
            set('q', prefix ? prefix[1] : value);
          }} placeholder={local ? `Try ${bundle.neighbourhoods[0].quality?.postalPrefixes?.slice(0, 3)}` : `Search ${bundle.cityName} areas`} />
        </label>
        <label className="hood-field">Order by
          <select value={order === 'high' || order === 'low' ? order : ''} onChange={e => set('order', e.target.value)}>
            <option value="">Area name</option>
            <option value="high">Highest value first</option>
            <option value="low">Lowest value first</option>
          </select>
        </label>
        <p className="hood-result-count" role="status">{rows.length} of {bundle.neighbourhoods.length} areas
          {rows.length > 0 && <><br />{mapLabel(bundle, layer)} · {measured} of {rows.length} results with data</>}
        </p>
        <ul className="hood-results">
          {rows.map(n => <li key={n.id}>{hasProfile(n) ? <Link to={pathFor(bundle.placeId, n.id)} onMouseEnter={() => setSelected(n.id)} onFocus={() => setSelected(n.id)}>
            <span><strong>{n.name}</strong><small>{n.metrics.population?.value == null ? 'Population unavailable' : `${bundle.definitions.population.label}: ${format(n.metrics.population.value, bundle.definitions.population)} · ${bundle.definitions.population.period}`}{censusFlagged(n) && ' · Census quality flag'}{n.description && ' · Local guide'}</small></span>
            <span className="hood-results__value">{format(n.metrics[layer]?.value, bundle.definitions[layer])}<Icon name="chevronRight" size={16} /></span>
          </Link> : <div className="hood-results__unavailable" tabIndex={0} onFocus={() => setSelected(n.id)}><strong>{n.name}</strong><small>Mapped boundary only. Profile data unavailable.</small></div>}</li>)}
        </ul>
        {!rows.length && <div className="hood-status"><p>No {areaType} matches “{query}”.</p><button className="text-link" onClick={() => set('q', '')}>Clear search</button></div>}
      </div>
    </div>
    <Perspectives bundle={bundle} />
    <Sources bundle={bundle} />
  </>;
}

function Coverage({ bundle }: { bundle: NeighbourhoodBundle }) {
  const ons = bundle.sources.find(source => source.id === 'ottawa-ons-map');
  return <p className="hood-coverage">{coverageSummary(bundle)}
    {ons && <> Data publicly available from the <a href={ons.url}>Ottawa Neighbourhood Study</a> (accessed {formatDate(ons.retrievedAt)}).
      By accessing these datasets you agree to the <a href="https://ons-sqo.ca/ons-terms-of-use/">ONS Terms of Use</a>.</>}
  </p>;
}

function Metric({ bundle, n, metric }: { bundle: NeighbourhoodBundle; n: Neighbourhood; metric: string }) {
  const def = bundle.definitions[metric];
  if (!def) return null;
  const value = n.metrics[metric];
  return <div className="hood-metric"><h3>{measureLabel(bundle, metric)}</h3><strong>{format(value?.value, def)}</strong><span>{formatDates(def.period)}</span><p>{value?.value == null ? value?.missingReason : def.note}</p><SourceLink sourceId={def.sourceId}>Source & definition</SourceLink></div>;
}

function Detail({ bundle, n }: { bundle: NeighbourhoodBundle; n: Neighbourhood }) {
  const areaType = bundle.areaType ?? 'neighbourhood';
  const local = !!bundle.definitions.carFree;
  const overviewMetrics = local ? ['carFree', 'transitAccess', 'population', 'occupiedDwellings']
    : ['population', 'households', 'householdSize', 'children', 'livingAlone', 'immigrants', 'recentImmigrants'];
  const housingMetrics = local ? ['broadband', 'wired']
    : ['occupiedDwellings', 'apartments', 'lowRiseApartments', 'detached', 'duplex', 'renters', 'majorRepairs', 'unsuitableHousing', 'shelterBurden', 'tenantShelter', 'rentBurden', 'subsidizedRent', 'crowding', 'transit', 'walkCycle', 'longCommute'];
  const hasHousing = housingMetrics.some(key => bundle.definitions[key]);
  const profileSource = bundle.sources.find(source => source.id === n.quality?.profileSourceId);
  const outsideMetrics = ['grocery', 'pharmacy', 'childcareAccess', 'primarySchool', 'secondarySchool', 'healthAccess', 'hospitals', 'parkAccess', 'libraryAccess', 'fires', 'floodplain', 'air', 'roadSafety', 'parkland', 'parks', 'rail', 'busStops', 'tramStops', 'libraries', 'communityCentres'];
  const overviewLayer = mapLayers(bundle)[0] ?? Object.keys(bundle.definitions)[0];
  return <>
    <header className="hood-hero hood-hero--detail"><div><p className="kicker">{areaType} / {bundle.cityName}</p><h1>{n.name}</h1><p className="dek">{local ? 'Everyday essentials, local services and transport near this area.' : 'A closer look at who lives here, their homes and how they get to work.'}</p></div><ButtonLink to={pathFor(bundle.placeId)} variant="outline">All {areaType}s</ButtonLink></header>
    <Coverage bundle={bundle} />
    <div className="hood-overview">
      <NeighbourhoodMap bundle={bundle} layer={overviewLayer} focus={n.id} />
      <div className="hood-facts">{overviewMetrics.map(metric => <Metric key={metric} bundle={bundle} n={n} metric={metric} />)}</div>
    </div>
    <div className="hood-actions">
      <ButtonLink to={`${pathFor(bundle.placeId)}?areaA=${encodeURIComponent(n.id)}`} variant="primary">Compare areas</ButtonLink>
    </div>
    {n.description && <section className="hood-description" aria-labelledby="hood-description-title"><p className="kicker">Local guide</p><h2 id="hood-description-title">Living in {n.name}</h2><p className="hood-note">Guide dated {formatDate(n.description.verifiedAt)}. Figures update separately. Each source lists its reference period. Editorial observations interpret the cited evidence and do not represent a survey of residents.</p><div className="hood-description__sections">{n.description.sections.map((section, i) => <article key={i}><span className="hood-description__kind">{section.kind === 'measured' ? 'Source facts' : 'Editorial interpretation'}</span><h3>{section.heading}</h3><p>{formatDates(section.text)}</p><div className="hood-description__citations">{section.sourceIds.map(id => <SourceLink key={id} sourceId={id}>{bundle.sources.find(source => source.id === id)?.title ?? id}</SourceLink>)}</div></article>)}</div></section>}
    {censusFlagged(n) && <p className="hood-coverage">The publisher flags census data quality for this area. Check the original census tables before relying on small differences.</p>}
    <ProfileSection id="homes" num="01" title={local ? 'Homes & internet' : 'Homes & getting around'} dek={local ? 'Service availability is modelled from 2021 dwellings and May 2026 coverage data.' : hasHousing ? 'A historical picture of the housing mix and journeys to work.' : 'More detail in the city’s community profile.'}>
      {hasHousing ? <div className="hood-metrics">{housingMetrics.map(metric => <Metric key={metric} bundle={bundle} n={n} metric={metric} />)}</div>
        : <p className="hood-note">Housing and commuting statistics have not been collected at this geography in this release. Check the official community profiles below.</p>}
      <div className="hood-actions"><ButtonAnchor href={profileSource?.url ?? bundle.links.profiles} variant="outline">{local ? 'Census counts by tract' : profileSource ? 'Official area profile' : 'Official area profiles'}</ButtonAnchor><ButtonLink to={`/place/${parent(bundle.placeId)}#housing`}>Metropolitan housing context</ButtonLink></div>
      <p className="hood-note">Current asking rents are not available at neighbourhood level here. Metropolitan rent figures describe a wider area.</p>
    </ProfileSection>
    <ProfileSection id="outside" num="02" title="Outside your front door" dek="Public spaces, transport and amenities from the available local data.">
      <div className="hood-metrics">{outsideMetrics.map(metric => <Metric key={metric} bundle={bundle} n={n} metric={metric} />)}</div>
      <div className="hood-place-lists">
        {!local && <div><h3>Park sites in this area</h3>{n.parks.length ? <ul>{n.parks.slice(0, 10).map((park, i) => <li key={`${park}-${i}`}>{park}</li>)}</ul> : <p>{n.metrics.parks?.value == null ? 'Park coverage is not available in this snapshot.' : 'No park sites matched by this source’s method.'}</p>}{n.parks.length > 10 && <details><summary>{n.parks.length - 10} more park sites</summary><ul>{n.parks.slice(10).map((park, i) => <li key={`${park}-${i}`}>{park}</li>)}</ul></details>}</div>}
        {local ? <div><h3>Getting around without a car</h3>
          <p className="hood-note">The car-free measure counts residents with groceries, a pharmacy and morning transit all within a modelled 1 km walk. Missing transit feeds can lower this share. Check evening and weekend service separately.</p>
          <p className="hood-note">A nearby school or child care centre does not guarantee a place. Check enrolment and catchment rules with the provider.</p>
        </div> : bundle.definitions.rail ? <div><h3>{bundle.transportLabel ?? 'Rail stations in or near the area'}</h3>{n.stations.length ? <ul>{n.stations.map(s => <li key={s.id}>{s.name}<small>{s.distanceToBoundaryM === 0 ? 'Inside the boundary' : `${s.distanceToBoundaryM} m from the boundary`}</small></li>)}</ul> : <p>{n.metrics.rail?.value == null ? 'Rail station coverage is not available in this snapshot.' : 'No listed rail stations inside or within 800 m of the boundary.'}</p>}<p className="hood-note">Check service and the route from your exact address. Proximity to an area’s boundary is not a walking distance from your home.</p></div>
          : bundle.definitions.busStops ? <div><h3>Bus stop coverage</h3><p>{bundle.definitions.busStops.note}</p><p className="hood-note">Snapshot · {formatDates(bundle.definitions.busStops.period)}. Check the route and timetable for your address. Stop counts alone cannot tell you how often buses run.</p></div> : <div><h3>Transport coverage</h3><p>Transport location data has not been collected for these areas.</p></div>}
        {!!n.amenities?.length && <div><h3>Local amenities</h3><ul>{n.amenities.map((amenity, i) => <li key={`${amenity.sourceId}-${i}`}>{amenity.name}<small>{amenity.category.replace(/([a-z])([A-Z])/g, '$1 $2')} · <SourceLink sourceId={amenity.sourceId}>Source</SourceLink></small></li>)}</ul></div>}
      </div>
    </ProfileSection>
    <Perspectives bundle={bundle} n={n} />
    <Sources bundle={bundle} />
  </>;
}

function Perspectives({ bundle, n }: { bundle: NeighbourhoodBundle; n?: Neighbourhood }) {
  if (!bundle.links.reddit || !bundle.links.hoodmaps) return <LocalChecks bundle={bundle} />;
  const reddit = new URL('search/', bundle.links.reddit);
  reddit.searchParams.set('q', n ? `"${n.name}"` : 'neighbourhood moving');
  reddit.searchParams.set('restrict_sr', 'on');
  return <section className="hood-perspectives" aria-labelledby="hood-perspectives-title">
    <div><p className="kicker">Local perspectives</p><h2 id="hood-perspectives-title">What’s it like to live here?</h2><p>Noise, atmosphere and everyday experiences are best checked with people who know the streets. Explore these external sources alongside the facts.</p></div>
    <div className="hood-perspectives__links">
      <a href={bundle.links.hoodmaps} target="_blank" rel="noreferrer noopener"><strong>Hoodmaps <Icon name="external" size={15} /></strong><span>A crowdsourced map of {bundle.cityName}. Informal opinions and humour; labels may be inaccurate or offensive.</span></a>
      <a href={reddit.toString()} target="_blank" rel="noreferrer noopener"><strong>{n ? `${n.name} on Reddit` : `r/${bundle.cityName}`} <Icon name="external" size={15} /></strong><span>Search residents’ discussions. Individual experiences, not a representative survey.</span></a>
      <a href={bundle.links.profiles} target="_blank" rel="noreferrer noopener"><strong>Official community profiles <Icon name="external" size={15} /></strong><span>Read the city’s fuller picture of the community and its residents.</span></a>
    </div>
    <p className="hood-note">Local experiences can differ from block to block. Visit the area at different times and check transport from the address you are considering.</p>
  </section>;
}

function Sources({ bundle }: { bundle: NeighbourhoodBundle }) {
  // The browser may resolve a shared fragment before the city snapshot has loaded.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!bundle.sources.some(source => id === `source-${source.id}`)) return;
    const target = document.getElementById(id);
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
      target.scrollIntoView({ block: 'start' });
    }
  }, [bundle]);
  return <section className="hood-sources" aria-labelledby="hood-sources-title">
    <h2 id="hood-sources-title">Sources & coverage</h2>
    <p>School enrolment, current asking rents, measured noise and neighbourhood crime rates are not included in this release.</p>
    {bundle.sources.map(source => <details key={source.id} id={`source-${source.id}`}>
      <summary>{source.title}</summary>
      <div>
        <p>{source.publisher} · {formatDates(source.referencePeriod ?? 'Reference period unavailable')}</p>
        <p>{source.releaseDate ? `Updated ${formatPeriod(source.releaseDate)}` : 'Update date unavailable'} · Snapshot retrieved {formatDate(source.retrievedAt)}</p>
        {source.id === bundle.boundarySourceId && <p>{formatDates(bundle.boundaryNote)}</p>}
        {source.id === bundle.definitions.population.sourceId && bundle.coverageNote && <p>{formatDates(bundle.coverageNote)}</p>}
        {Object.entries(bundle.definitions).filter(([, d]) => d.sourceId === source.id).map(([key, d]) => <p key={key}>
          <strong>{mapLabel(bundle, key)}</strong> {d.note}{d.geographicScope && <> Geography · {formatDates(d.geographicScope)}</>}
        </p>)}
        {source.notes?.map((note, i) => <p key={i}>{formatDates(note)}</p>)}
        {source.attribution && <p>{formatDates(source.attribution)}</p>}
        <p>{source.licence}{source.referral && <> · <a href={source.referral.url}>{source.referral.label}</a></>}</p>
        <a href={source.url} target="_blank" rel="noreferrer noopener">Open source dataset ↗</a>
      </div>
    </details>)}
  </section>;
}
