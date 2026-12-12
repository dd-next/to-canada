import type { Place } from '../../types/contract';
import estimates from '../../data/municipal-connectivity.json';

export function MunicipalConnectivity({ place }: { place: Place }) {
  const row = estimates.find(item => item.csduid === place.geo.principalCsd?.id);
  if (!row) return null;
  const share = (weight: number) => {
    const percent = 100 * weight / row.occupied;
    return percent >= 99.95 && weight < row.occupied ? '>99.9%' : percent.toFixed(1) + '%';
  };

  return (
    <section id="connectivity" className="psec" aria-labelledby="connectivity-h">
      <header className="psec__head">
        <div className="psec__titles">
          <h2 id="connectivity-h" className="psec__title">Home internet availability</h2>
          <p className="psec__dek">
            Estimated share of occupied homes in {place.name} with advertised speeds of at least
            50 Mbps download and 10 Mbps upload. ISED and CRTC data released May 28, 2026.
          </p>
        </div>
      </header>
      <div className="ppanel">
        <dl className="pdl">
          <dt>Wired or wireless</dt><dd>{share(row.combined)}</dd>
          <dt>Wired available</dt><dd>{share(row.wired)}</dd>
        </dl>
        <p className="ppanel__text">
          Check the <a href="https://ised-isde.canada.ca/app/scr/sittibc/web/bbmap?lang=eng">National Broadband Map</a> and
          confirm service and installation costs with a provider before signing a lease.
        </p>
        <p className="ppanel__note">
          We weighted the current coverage layer in <a href="https://open.canada.ca/data/en/dataset/00a331db-121b-445d-b119-35dbbe3eedd9">National Broadband Data</a> by
          the <a href="https://open.canada.ca/data/en/dataset/b3a1d603-19ca-466c-ae95-b5185e56addf">modelled distribution</a> of
          {' '}{row.occupied.toLocaleString('en-CA')} private dwellings occupied by usual residents in the 2021 census subdivision ({row.csduid}).
          Wired service counts in both figures. We exclude satellite and mobile service. The release gives no single observation date or measured speeds at individual homes.
        </p>
      </div>
    </section>
  );
}
