import type { Place } from '../../types/contract';
import directory from '../../data/familyServices.json';
import { ProfileSection } from './ProfileSection';

const bc = 'https://catalogue.data.gov.bc.ca/dataset/';
const careExamples: Record<string, [string, string, string]> = {
  banff: ['Banff Child Care Centre', 'Town of Banff', 'https://www.banff.ca/1382/Childcare'],
  canmore: ['Canmore Preschool Society', 'Provider contact', 'https://canmorepreschool.com/contact-us/'],
  'red-deer': ['BrightPath Oriole Park', 'Provider website', 'https://brightpathkids.com/locations/oriole-park'],
  lethbridge: ['Lethbridge Montessori School · Forestry Campus preschool', 'Provider website', 'https://lethbridgemontessori.ca/'],
};

export function FamilyServices({ place, num = '01' }: { place: Place; num?: string }) {
  const record = directory.places[place.id as keyof typeof directory.places];
  if (!record) return null;
  const example = careExamples[place.id];
  const isBC = place.province === 'BC';

  return (
    <ProfileSection id="family-services" num={num} title="Schools, child care and hospitals"
      dek={<>These listings use the locality name {place.name}. Addresses can fall outside the census boundary.</>}>
      <div className="ppanel" style={{ marginBottom: 'var(--s-6)' }}>
        <div className="pstats" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' }}>
          <div>
            <h3 className="ppanel__title">Schools</h3>
            <p className="ppanel__text">{record.schools} {isBC
              ? `standard school listing${record.schools === 1 ? '' : 's'}`
              : 'listings offering elementary, junior high or senior high grades'}</p>
            <p className="ppanel__note">{isBC
              ? <><a href={bc + '95da1091-7e8c-4aa6-9c1b-5ab159ea7b42'}>BC K–12 directory</a> · {directory.bcSchools}</>
              : <><a href={directory.abSchoolsUrl}>Alberta Education (XLSX)</a> · {directory.abSchools}</>}</p>
          </div>
          <div>
            <h3 className="ppanel__title">Child care</h3>
            {example ? <>
              <p className="ppanel__text">{example[0]}</p>
              <p className="ppanel__note">One example only. <a href={example[2]}>{example[1]}</a> · checked 2026-12-12</p>
            </> : <>
              <p className="ppanel__text">{record.childcare} licensed group or family care {record.childcare === 1 ? 'record' : 'records'}</p>
              <p className="ppanel__note"><a href={bc + '4cc207cc-ff03-44f8-8c5f-415af5224646'}>BC Child Care Map</a> · {directory.bcCare}</p>
            </>}
          </div>
          <div>
            <h3 className="ppanel__title">Hospitals</h3>
            <p className="ppanel__text">{record.hospitals.join(', ') || 'No matching hospital listing. Other local care may be available.'}</p>
            <p className="ppanel__note">{isBC
              ? <><a href={bc + '383eaf98-afd7-436a-9556-67ecf14f64a7'}>Hospitals in BC</a> · {directory.bcHospitals}</>
              : <><a href="https://www.arcgis.com/home/item.html?id=5d6702703b504379ac22d38e32a24bdc">Alberta Health Services</a> · 2022</>}</p>
          </div>
        </div>
        <p className="ppanel__note">Directories checked {directory.retrieved}. Listings can share a site.
          Confirm school catchments, child care openings and current hospital services directly.
          Travel times and emergency coverage are unverified.</p>
      </div>
    </ProfileSection>
  );
}
