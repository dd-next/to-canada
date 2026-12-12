import { Link } from 'react-router-dom';
import type { Place, ProvinceCode } from '../../types/contract';
import { healthContext, type SurveyCell } from '../../data/regionalCare';
import { Disclosure } from '../ui/Disclosure';
import { SourceNote } from '../ui/SourceNote';

// Link to the authority responsible for registration or local services. No availability is inferred.
const resources: Record<ProvinceCode, [string, string][]> = {
  BC: [
    ['Health Connect Registry', 'https://www.healthlinkbc.ca/find-care/health-connect-registry'],
    ['Find hospitals and clinics', 'https://www.healthlinkbc.ca/find-care/find-health-services'],
  ],
  AB: [['Find a doctor, hospital or facility', 'https://www.albertahealthservices.ca/findhealth/']],
  SK: [
    ['Primary health care locations', 'https://www.saskhealthauthority.ca/facilities-locations?field_facility_type=97'],
    ['Facilities and hospitals', 'https://www.saskhealthauthority.ca/facilities-locations'],
  ],
  MB: [['Family Doctor Finder registration', 'https://www.gov.mb.ca/health/familydoctorfinder/']],
  ON: [['Health Care Connect registration', 'https://hcc3.hcc.moh.gov.on.ca/HCCWeb/']],
  QC: [['Québec Family Doctor Finder and regional exceptions', 'https://www.ramq.gouv.qc.ca/en/citizens/health-insurance/find-family-doctor']],
  NB: [
    ['NB Health Link', 'https://nbhealthlink.ca/'],
    ['Horizon facilities', 'https://horizonnb.ca/facilities/'],
    ['Vitalité Health Network', 'https://vitalitenb.ca/en/'],
  ],
  NS: [
    ['Primary care options and family practice registry', 'https://www.nshealth.ca/primary-care-and-family-medicine'],
    ['Mobile primary care clinics', 'https://www.nshealth.ca/mobileprimarycareclinics'],
    ['Hospitals and other facilities', 'https://www.nshealth.ca/locations-and-facilities'],
  ],
  PE: [
    ['Find a family doctor or nurse practitioner', 'https://www.princeedwardisland.ca/en/service/find-a-family-doctor-or-nurse-practitioner'],
    ['Walk-in clinics', 'https://www.princeedwardisland.ca/en/information/health-pei/walk-in-clinics'],
  ],
  NL: [
    ['Patient Connect NL and walk-in clinics', 'https://nlhealthservices.ca/find-health-care/primary-care-options/care-options/'],
    ['Find health care', 'https://nlhealthservices.ca/find-health-care/'],
  ],
  YT: [
    ['Hospitals and community health centres', 'https://yukon.ca/en/health-and-wellness/care-services/find-hospital-or-health-centre'],
  ],
  NT: [
    ['Regional services', 'https://www.nthssa.ca/en/regional-portals'],
    ['Hospital and health centre contacts', 'https://www.nthssa.ca/en/contacts'],
  ],
  NU: [
    ['Community health centres', 'https://www.gov.nu.ca/en/health/community-health-centres'],
    ['Health facilities and hospital', 'https://www.gov.nu.ca/en/health/health-facilities'],
  ],
};

function SurveyResult({ label, cell }: { label: string; cell: SurveyCell }) {
  return <div className="health-result">
    <dt>{label}</dt>
    <dd>{cell.value === null ? cell.reason : <>
      <strong>{cell.value.toFixed(1)}%</strong>
      <span> ({cell.low.toFixed(1)}–{cell.high.toFixed(1)}%)</span>
      {cell.caution && <span> · Use with caution</span>}
    </>}</dd>
  </div>;
}

const interval = (item: { value: number; low: number; high: number }) =>
  <><strong>{item.value.toFixed(1)}%</strong> (95% interval {item.low.toFixed(1)}–{item.high.toFixed(1)}%)</>;

export function RegionalHealth({ place }: { place: Place }) {
  const { survey, service, supply, split, territory, hospitalRecords, regular, family } = healthContext(place);
  const ed = service?.emergency;
  const jurisdiction = place.geo.province.name;
  const provider = survey?.provider;
  const patient = survey?.nextDay;
  const surveyArea = place.province === 'AB' ? 'statcan-hr2024' : 'statcan-hr2025';
  return <div className="health-context">
    <div className="ppeople">
      <section className="ppanel">
        <h3 className="ppanel__title">Primary care · 2025</h3>
        {provider && patient ? <>
          <p className="ppanel__text"><strong>{survey?.name}</strong> · Health region for the principal municipality. Other places can share this result.</p>
          <dl className="health-results">
            <SurveyResult label="Adults with a primary care provider" cell={provider} />
            <SurveyResult label="Seen the same or next day" cell={patient} />
          </dl>
          <p className="ppanel__note">Adults aged 18+ could report a family doctor, nurse practitioner or health team. The survey excludes private-pay arrangements and stand-alone locums.</p>
          <p className="ppanel__note">The second share covers adults who consulted a provider when sick or concerned in the past year. Parentheses show confidence intervals. Wide intervals mean greater uncertainty.</p>
          <SourceNote sourceId={['cihi-880', 'cihi-888', surveyArea]} />
          <Link className="link" to={`/?metric=health_primary&place=${place.id}`}>Explore regional primary care →</Link>
        </> : <p className="ppanel__text">{split.length
          ? `${place.name} crosses ${split.join(', ')}. We show no single estimate for the municipality.`
          : `CIHI does not report a separate health region in the 2025 survey for ${jurisdiction}.`}</p>}
        {territory && regular && <>
          <p className="ppanel__text"><strong>{regular.name} · 2022</strong> · Across the territory, {interval(regular)} of residents aged 12+ reported a regular provider. This broader definition includes other health professionals. An estimated {(100 - regular.value).toFixed(1)}% had no regular provider (100% minus the published share).</p>
          <p className="ppanel__note">The 2021–2022 Canadian Community Health Survey used only 2022 interviews here. This estimate cannot describe access in {place.name} alone.</p>
          <SourceNote sourceId="statcan-13-10-0805-01" />
        </>}
      </section>
      <section className="ppanel">
        <h3 className="ppanel__title">{supply?.physicians != null ? 'Family medicine and emergency care' : 'Emergency care'}</h3>
        {supply && <>
          <p className="ppanel__text"><strong>{supply.name} · 2025</strong>{supply.physicians != null
            ? <> · <strong>{supply.physicians.toFixed(1)}</strong> family medicine physicians per 100,000 residents.</>
            : ' · CIHI delayed Ontario’s physician counts while reviewing methods.'}</p>
          {supply.physicians != null && <p className="ppanel__note">Headcounts include emergency family medicine. They do not indicate who accepts new patients.{territory && ' Territory-wide counts exclude visiting physicians.'}
            {place.province === 'BC' && ' HSDA means health service delivery area, a subdivision of the health authority.'}
            {place.province === 'AB' && ' Physician and emergency data use corridors. The primary care survey uses earlier zones.'}</p>}
        </>}
        <p className="ppanel__text"><strong>{service?.name ?? jurisdiction} · 2025/26</strong>{ed?.p90 != null
          ? <> · 90% of reporting emergency department visits reached a first physician assessment within <strong>{ed.p90.toFixed(1)} hours</strong>.</>
          : ed ? ' · CIHI suppressed the emergency wait.' : ' · No matched regional emergency wait.'}</p>
        {ed?.p90 != null && <p className="ppanel__note">{ed.partial && <strong>Partial hospital coverage. </strong>}
          From triage or registration, whichever came first. Fiscal year data cannot predict today’s wait.</p>}
        <SourceNote sourceId={territory ? ['cihi-family-supply', 'cihi-811'] : ['cihi-family-supply', 'cihi-811', 'statcan-hr2025']} />
      </section>
    </div>
    <section className="ppanel">
      <h3 className="ppanel__title">Find care in {place.name}</h3>
      <p className="ppanel__text">Check eligibility, registration and clinic hours with the local authority before visiting. Joining a waiting list does not guarantee a match.</p>
      {service?.id === '2417' && <p className="ppanel__text">The Québec Family Doctor Finder excludes Nunavik. Contact your local health centre instead.</p>}
      {place.province === 'PE' && <p className="ppanel__note">Health PEI directs visitors to these pages. We could not verify the registration terms or clinic schedules.</p>}
      <ul className="health-links">
        {resources[place.province].map(([name, href]) => <li key={href}><a className="link" href={href}>{name}</a></li>)}
        {place.id === 'whitehorse' && <>
          <li><a className="link" href="https://yukon.ca/en/find-primary-care-provider">Whitehorse area provider registry</a></li>
          <li><a className="link" href="https://yukon.ca/en/health-and-wellness/care-services/get-walk-medical-services-whitehorse">Whitehorse walk-in services</a></li>
        </>}
        <li><a className="link" href="https://www.canada.ca/en/health-canada/services/health-cards.html">Health Canada · provincial and territorial health cards</a></li>
      </ul>
      <Disclosure summary="Historical hospital and provider records">
        <div className="health-history">
          <p className="ppanel__text"><strong>{place.geo.principalCsd?.name} · 2019–2020</strong> · {hospitalRecords
            ? `${hospitalRecords} hospital ${hospitalRecords === 1 ? 'record' : 'records'} in Statistics Canada’s facility inventory for the municipal code.`
            : 'The inventory has no matched hospital record. This does not imply there was no hospital.'} The inventory includes specialized sites and can omit facilities. Check the directories above for current services.</p>
          <SourceNote sourceId="statcan-odhf" />
          {!territory && regular && <>
            <p className="ppanel__text"><strong>{regular.name} · {place.geo.cmaPart ? 'CMA part' : 'CMA'} · 2021–2022</strong> · {interval(regular)} of people aged 12+ had a regular provider, including other professionals. The estimated share without one was <strong>{(100 - regular.value).toFixed(1)}%</strong> (100% minus the published share).</p>
            <p className="ppanel__note">Historical metropolitan boundaries. Survey methods and response rates changed between years. This measure differs from the 2025 primary care question.</p>
            <SourceNote sourceId="statcan-13-10-0805-01" />
          </>}
          {family && <>
            <p className="ppanel__text"><strong>{family.name} · province · 2013</strong> · {interval(family)} of the household population aged 15+ had a regular family or general physician for routine care. The physician-only measure ends in 2013. It cannot establish current access.</p>
            <SourceNote sourceId="statcan-13-10-0484-01" />
          </>}
        </div>
      </Disclosure>
    </section>
  </div>;
}
