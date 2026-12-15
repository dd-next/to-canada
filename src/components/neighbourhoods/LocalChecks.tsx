import { Link } from 'react-router-dom';
import tractCities from '../../data/tract-cities.json';
import type { NeighbourhoodBundle } from '../../types/neighbourhoods';
import { Icon } from '../ui/Icon';

// ECCC lists a city page for these places. Metro Vancouver has four forecast
// areas, and Waterloo has no separate entry, so keep the provincial selector.
const air: Record<string, string> = {
  montreal: 'qcaq-001', mississauga: 'onaq-004', hamilton: 'onaq-009',
  brampton: 'onaq-002', london: 'onaq-011', 'kitchener-waterloo': 'onaq-030',
  regina: 'skaq-001', saskatoon: 'skaq-002', 'st-johns': 'nlaq-001',
};

export function LocalChecks({ bundle }: { bundle: NeighbourhoodBundle }) {
  const city = tractCities.find(c => c.id === bundle.placeId);
  if (!city) return null;
  const airPage = air[city.id] ?? `provincial_summary/${city.province.toLowerCase()}`;
  const resources = [
    [`Air quality · ${air[city.id] ? city.name : city.province}`, `https://weather.gc.ca/airquality/pages/${airPage}_e.html`,
      'Check the latest Air Quality Health Index and forecast for your area.'],
    ['Wildfire map', 'https://cwfis.cfs.nrcan.gc.ca/en/interactive-map',
      'See current fires and danger conditions. Historical records cannot tell you today’s risk.'],
    ['Flood risk', city.province === 'QC' ? 'https://zonesinondables.mrnf.gouv.qc.ca/' : 'https://www.canada.ca/en/campaign/flood-ready.html',
      'Look up local flood maps and ask the municipality about a property before you sign.'],
    ['Home internet', 'https://ised-isde.canada.ca/app/scr/sittibc/web/bbmap?lang=eng',
      'Check advertised coverage, then confirm installation with a provider.'],
  ];
  return <section className="hood-perspectives" aria-labelledby="local-checks-title">
    <div>
      <p className="kicker">Before signing a lease</p>
      <h2 id="local-checks-title">Check the address</h2>
      <p>The map describes a whole census tract. Confirm the actual walk to school and test your commute at the time you expect to travel.</p>
      <p className="hood-note">Official links checked Dec 15, 2026. Follow local emergency alerts for current conditions.</p>
    </div>
    <div className="hood-perspectives__links">
      {resources.map(([title, href, note]) => <a key={title} href={href} target="_blank" rel="noreferrer noopener">
        <strong>{title} <Icon name="external" size={15} /></strong><span>{note}</span>
      </a>)}
      <Link to={`/place/${city.parent}#community-safety`}><strong>Community safety</strong>
        <span>Police reports cover larger areas and cannot establish personal risk on a specific street.</span>
      </Link>
    </div>
  </section>;
}
