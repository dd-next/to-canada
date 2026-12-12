import './MunicipalEnvironment.css';
import type { Place } from '../../types/contract';
import evidence from '../../data/municipal-environment.json';

const provinces = {
  BC: {
    name: 'British Columbia',
    status: 'https://www2.gov.bc.ca/gov/content/safety/wildfire-status/wildfire-situation',
    history: 'https://www2.gov.bc.ca/gov/content/safety/wildfire-status/about-bcws/wildfire-history/wildfire-season-summary',
    summary: 'The BC Wildfire Service reported 1,370 wildfire starts and 886,300 hectares burned across the province in 2025.',
    archive: '2025 season summary',
  },
  AB: {
    name: 'Alberta',
    status: 'https://www.alberta.ca/wildfire-status',
    history: 'https://www.alberta.ca/wildfire-maps-and-data',
    summary: 'Alberta Wildfire reports on the Forest Protection Area. Check municipal or national park alerts as well for fires outside its jurisdiction.',
    archive: '2006–2025 wildfire records',
  },
};

export function MunicipalEnvironment({ place }: { place: Place }) {
  const code = place.province;
  if (code !== 'BC' && code !== 'AB') return null;
  const province = provinces[code];
  const entry = evidence.find(row => row.id === place.id);
  const station = entry?.station;
  const air = entry?.aqhi ?? `https://weather.gc.ca/airquality/pages/provincial_summary/${code.toLowerCase()}_e.html`;
  return (
    <section id="environment" className="psec municipal-environment" aria-labelledby="environment-h">
      <header className="psec__head">
        <div className="psec__titles">
          <h2 id="environment-h" className="psec__title">Climate, air quality and wildfires</h2>
          <p className="psec__dek">Sources checked December 12, 2026. Open the official reports for current conditions.</p>
        </div>
      </header>
      <div className="municipal-environment__columns">
        <div className="ppanel">
          <h3 className="ppanel__title">Seasonal temperatures</h3>
          {station ? (
            <>
              <p className="ppanel__text">Mean daily temperatures at the {station.name} composite station, 1991–2020.</p>
              <dl className="pdl">
                <dt>January</dt><dd>{station.january.toFixed(1)} °C</dd>
                <dt>July</dt><dd>{station.july.toFixed(1)} °C</dd>
              </dl>
              <p className="ppanel__note">The record covers at least {station.quality === 'C' ? 20 : 25} years. Temperatures can vary by neighbourhood.</p>
              <p><a href={station.url}>Environment Canada climate normals</a></p>
            </>
          ) : (
            <p className="ppanel__text">No local station match verified here. Search the <a href="https://climate.weather.gc.ca/climate_normals/">Canadian Climate Normals</a> for station records.</p>
          )}
        </div>
        <div className="ppanel">
          <h3 className="ppanel__title">Air quality</h3>
          <p className="ppanel__text">
            {entry?.aqhi ? 'Check the observation time and forecast before planning outdoor activity.' : 'No local forecast area matched by name. Check which areas report in the province.'}
          </p>
          <p><a href={air}>{entry?.aqhi ? place.name : province.name} Air Quality Health Index</a></p>
        </div>
        <div className="ppanel">
          <h3 className="ppanel__title">Wildfires in {province.name}</h3>
          <p className="ppanel__text">{province.summary}</p>
          <p className="ppanel__note">Provincial records cannot establish fire risk or smoke exposure at an address.</p>
          <p><a href={province.status}>Current wildfire status</a> · <a href={province.history}>{province.archive}</a></p>
        </div>
      </div>
    </section>
  );
}
