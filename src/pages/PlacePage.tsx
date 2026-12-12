import { useCallback, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Occupation, Place, ProgramRecord, Series, WageTable } from '../types/contract';
import type { JobSearchConfig } from '../adapters/jobs';
import type { CoreData } from '../data/core';
import { municipalPlaces, useExplorer } from '../data/explorer';
import { affordabilitySources } from '../data/affordability';
import { useJSON } from '../data/useJSON';
import { usePageTitle } from '../lib/hooks';
import { describeMatch, searchPlaces } from '../lib/places';
import { useSearchParamState } from '../lib/state';
import { INDEX_PATH, useInsightFiles, type InsightSummary } from '../components/insights/model';
import { useScrollReset } from '../components/insights/scroll';
import { ClimateSection, hasClimateData } from '../components/place/ClimateSection';
import { MunicipalEnvironment } from '../components/place/MunicipalEnvironment';
import { safetySourceId } from '../data/safety';
import { MunicipalSafety, policeService } from '../components/place/MunicipalSafety';
import { MunicipalConnectivity } from '../components/place/MunicipalConnectivity';
import { CostSection } from '../components/place/CostSection';
import { HousingSection } from '../components/place/HousingSection';
import { NeighbourhoodSection } from '../components/place/NeighbourhoodSection';
import { ImmigrationSection, hasImmigrationData, programsFor } from '../components/place/ImmigrationSection';
import { latestPlan, noticeId } from '../data/permitAllocations';
import PlaceStudy from '../components/study/PlaceStudy';
import { KeyFacts } from '../components/place/KeyFacts';
import { PeopleSection, hasPeopleData } from '../components/place/PeopleSection';
import { HealthAccess } from '../components/place/HealthAccess';
import { PlaceFindings } from '../components/place/PlaceFindings';
import { MunicipalHousing } from '../components/place/MunicipalHousing';
import { MunicipalRents } from '../components/place/MunicipalRents';
import { PlaceHero } from '../components/place/PlaceHero';
import { IslandTransit } from '../components/place/IslandTransit';
import { FamilyServices } from '../components/place/FamilyServices';
import { PlaceSources } from '../components/place/PlaceSources';
import { ProfileSection, SectionNav, type NavItem } from '../components/place/ProfileSection';
import { Tradeoffs } from '../components/place/Tradeoffs';
import { LicensingLookup } from '../components/occupation/LicensingLookup';
import { WorkSection } from '../components/place/WorkSection';
import { ButtonLink } from '../components/ui/Button';
import { Kicker } from '../components/ui/SectionHeader';
import '../styles/place.css';

export default function PlacePage() {
  const { placeId = '' } = useParams();
  const core = useExplorer();
  const place = core.placeById.get(placeId);
  return place ? <Profile key={place.id} place={place} core={core} /> : <PlaceNotFound id={placeId} core={core} />;
}

function PlaceNotFound({ id, core }: { id: string; core: CoreData }) {
  const matches = useMemo(() => searchPlaces(core.places, id.replace(/[-_+]+/g, ' '), 5), [core.places, id]);
  usePageTitle(`No profile for “${id}”`);
  return (
    <div className="page">
      <div className="pmissing">
        <Kicker>Place profiles</Kicker>
        <h1 className="h1">No profile for “{id}”.</h1>
        <p className="dek">
          Search the {core.places.length} available profiles. Some municipalities appear only within a larger metropolitan area.
        </p>
        {matches.length > 0 && (
          <div>
            <p className="label">Did you mean</p>
            <ul className="pmissing__list">
              {matches.map((m) => (
                <li key={m.place.id}>
                  <Link to={`/place/${m.place.id}`}>
                    <strong>{m.place.name}</strong>
                    <span>{describeMatch(m)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="cluster">
          <ButtonLink to="/" variant="primary" icon="map">
            Find a place on the map
          </ButtonLink>
          <ButtonLink to="/insights" variant="outline">
            Read the insights
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}

function Profile({ place, core }: { place: Place; core: CoreData }) {
  const municipal = municipalPlaces.has(place.id);
  const [noc, setNoc] = useSearchParamState('noc');
  const occupations = useJSON<Occupation[]>('occupations.json');
  const occupation = useMemo(() => (noc ? (occupations.data?.find((o) => o.noc === noc) ?? null) : null), [noc, occupations.data]);
  const wages = useJSON<WageTable>(noc ? 'wages.json' : null);
  const jobs = useJSON<JobSearchConfig>('job_search.json');
  const seriesPath = `series/${encodeURIComponent(place.id)}.json`;
  const seriesState = useJSON<Series[]>(core.manifest.files[seriesPath] ? seriesPath : null);
  const series = seriesState.data;
  const showImm = hasImmigrationData(core);
  const showStudy = !!core.manifest.files['study/schools.json'];
  const programs = useJSON<ProgramRecord[]>(showImm ? 'programs.json' : null);
  const index = useJSON<InsightSummary[]>(INDEX_PATH);
  const relatedIds = useMemo(() => (index.data ? index.data.filter((i) => i.relatedPlaceIds.includes(place.id)).map((i) => i.id) : null), [index.data, place.id]);
  const insights = useInsightFiles(relatedIds);
  usePageTitle(municipal ? place.name : `${place.name} — ${place.statLabel}`);
  useScrollReset(place.id);

  const showClimate = municipal || hasClimateData(core, series);
  const showPeople = hasPeopleData(core);
  const hasNeighbourhoods = !!core.manifest.files[`neighbourhoods/${place.id}.json`];
  const showNeighbourhoods = municipal || hasNeighbourhoods;

  const healthTitle = municipal ? 'Quality of life' : 'Health care';
  const sections: NavItem[] = [
    { id: 'facts', label: 'Key facts' },
    { id: 'tradeoffs', label: 'Tradeoffs' },
    { id: 'work', label: 'Work' },
    { id: 'housing', label: 'Housing' },
    ...(showNeighbourhoods ? [{ id: 'neighbourhoods', label: 'Neighbourhoods' }] : []),
    { id: 'cost', label: 'Everyday costs' },
    ...(showClimate ? [{ id: 'climate', label: 'Climate' }] : []),
    { id: 'health', label: healthTitle },
    { id: 'community-safety', label: 'Community Safety' },
    ...(showPeople ? [{ id: 'people', label: 'People & language' }] : []),
    ...(showImm ? [{ id: 'immigration', label: 'Immigration' }] : []),
    ...(showStudy ? [{ id: 'study', label: 'Study' }] : []),
    { id: 'findings', label: 'In the insights' },
    { id: 'sources', label: 'Sources & methods' },
  ];
  const num = (id: string) => String(sections.findIndex((s) => s.id === id) + 1).padStart(2, '0');

  const missing = [
    !showClimate && 'climate normals (Environment and Climate Change Canada, 1991–2020)',
    !showPeople && 'Census 2021 profiles (language, commuting, households, immigrant shares)',
    !showImm && 'immigration admissions and programs',
  ].filter((x): x is string => !!x);

  const sourceIds = useMemo(() => {
    const ids = new Set<string>([safetySourceId(), ...affordabilitySources.map(source => source.id)]);
    const service = policeService(place);
    if (service) ids.add(safetySourceId(service.data.table));
    if (showStudy) ids.add(noticeId(latestPlan.year));
    for (const o of core.obsIndex.get(place.id)?.values() ?? []) ids.add(o.sourceId);
    for (const s of series ?? []) ids.add(s.sourceId);
    if (place.population) ids.add(place.population.sourceId);
    if (place.climateStation) ids.add(place.climateStation.sourceId);
    if (noc && wages.data) ids.add(wages.data.sourceId);
    if (programs.data) for (const p of programsFor(programs.data, place)) ids.add(p.sourceId);
    for (const ins of insights.insights) for (const f of ins.findings) if (f.placeIds.includes(place.id)) f.sourceIds.forEach((id) => ids.add(id));
    return [...ids];
  }, [core.obsIndex, place, series, noc, wages.data, programs.data, insights.insights, showStudy]);

  const pickProfession = useCallback(() => {
    const input = document.querySelector<HTMLInputElement>('#work input[role="combobox"]');
    document.getElementById('work')?.scrollIntoView({ block: 'start' });
    input?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="place">
      <div className="page place__top">
        <PlaceHero place={place} places={core.places} />
      </div>
      <SectionNav items={sections} label={`Sections of the ${place.name} profile`} />
      <div className="page place__body">
        <ProfileSection id="facts" num={num('facts')} title="Key facts" dek={municipal
          ? 'Population, commuting and housing use 2021 municipal boundaries. Rental surveys, budget benchmarks and wages can cover larger areas.'
          : `The headline numbers for the ${place.statLabel}, each with its period, geography and source.`}>
          <KeyFacts core={core} place={place} municipal={municipal} occupation={occupation} wages={wages.data} wagesLoading={wages.loading} onPickProfession={pickProfession} />
          {municipal && (
            <div className="cluster municipal-actions">
              <ButtonLink to={`/?metric=municipal_population&place=${place.id}`} icon="map">Map municipal population</ButtonLink>
              <ButtonLink to={`/jobs?area=${place.id}`}>Check local postings</ButtonLink>
            </div>
          )}
        </ProfileSection>

        <ProfileSection
          id="tradeoffs"
          num={num('tradeoffs')}
          title="Tradeoffs"
          dek={`How ${place.name} compares with the other places that publish the same measure for the same period. Facts, not a score.`}
        >
          <Tradeoffs core={core} place={place} municipal={municipal} />
        </ProfileSection>

        <ProfileSection
          id="work"
          num={num('work')}
          title="Work"
          dek={occupation ? `Pay for ${occupation.title.toLowerCase()} and the local job market.` : 'Pay in your occupation, the local job market and where to search for openings.'}
        >
          <WorkSection
            core={core}
            place={place}
            noc={noc}
            onNoc={(v) => setNoc(v, { replace: true })}
            occupations={occupations}
            occupation={occupation}
            wages={wages}
            jobs={jobs}
            series={series}
            seriesLoading={seriesState.loading}
          />
          <LicensingLookup noc={noc} province={place.province} placeId={place.id} />
        </ProfileSection>

        <ProfileSection id="housing" num={num('housing')} title="Housing" dek={municipal
          ? 'Rental surveys and census costs can cover different areas and periods.'
          : 'What a new lease costs, what sitting tenants pay, vacancy and how rent prices are moving.'}>
          {municipal
            ? <MunicipalRents place={place} observations={core.obsIndex.get(place.id)} />
            : <HousingSection core={core} place={place} series={series} seriesLoading={seriesState.loading} />}
          <MunicipalHousing place={place} />
        </ProfileSection>

        {showNeighbourhoods && (
          <ProfileSection id="neighbourhoods" num={num('neighbourhoods')} title="Neighbourhoods"
            dek={hasNeighbourhoods && 'Zoom in from the city to the places you might call home.'}>
            <NeighbourhoodSection placeId={place.id} name={place.name} />
          </ProfileSection>
        )}

        <ProfileSection id="cost" num={num('cost')} title="Everyday costs" dek="Statistics Canada’s basic-basket benchmark for the area, scaled to your household.">
          <CostSection core={core} place={place} />
        </ProfileSection>

        {showClimate && (
          <ProfileSection id="climate" num={num('climate')} title="Climate"
            dek={!municipal && 'Thirty-year normals from the nearest long-record weather station.'}>
            {municipal ? <MunicipalEnvironment place={place} /> : <ClimateSection core={core} place={place} series={series} />}
          </ProfileSection>
        )}

        <HealthAccess place={place} num={num('health')} title={healthTitle}>
          {municipal && <>
            <FamilyServices place={place} />
            <IslandTransit placeId={place.id} />
            <MunicipalConnectivity place={place} />
          </>}
        </HealthAccess>
        <MunicipalSafety place={place} num={num('community-safety')} />

        {showPeople && (
          <ProfileSection id="people" num={num('people')} title="People & language" dek={municipal
            ? 'Population and commuting within the 2021 municipal boundary.'
            : 'Who lives here, the languages they speak and how they get to work — Census 2021.'}>
            <PeopleSection core={core} place={place} municipal={municipal} />
          </ProfileSection>
        )}

        {showImm && (
          <ProfileSection id="immigration" num={num('immigration')} title="Immigration"
            dek={!municipal && 'New permanent residents who chose this destination, what happened five years on, and the programs that apply.'}>
            <ImmigrationSection core={core} place={place} series={series} programs={programs} municipal={municipal} />
          </ProfileSection>
        )}

        {showStudy && <ProfileSection id="study" num={num('study')} title="Study">
          <PlaceStudy place={place} />
        </ProfileSection>}
        <ProfileSection id="findings" num={num('findings')} title="In the insights" dek={`Findings that mention ${place.name}.`}>
          <PlaceFindings place={place} insights={insights.insights} loading={insights.loading || index.loading} />
        </ProfileSection>

        <ProfileSection id="sources" num={num('sources')} title="Sources & methods" dek={municipal
          ? 'Sources for the profile measures. Local reports and directories are linked in their sections.'
          : 'Every source used on this page, with its dates.'}>
          <PlaceSources core={core} sourceIds={sourceIds} missing={missing} />
        </ProfileSection>
      </div>
    </div>
  );
}
