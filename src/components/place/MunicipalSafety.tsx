import type { Place } from '../../types/contract';
import snapshot from '../../data/municipal-safety.json';

const services: Partial<Record<string, typeof snapshot.banff>> = snapshot;
const tables = { BC: '35-10-0063-01', AB: '35-10-0190-01' };

export function MunicipalSafety({ place }: { place: Place }) {
  if (place.province !== 'BC' && place.province !== 'AB') return null;
  const table = tables[place.province];
  const url = 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=' + table.replaceAll('-', '');
  const record = services[place.id];
  return (
    <section id="community-safety" className="psec" aria-labelledby="safety-h">
      <header className="psec__head">
        <div className="psec__titles">
          <h2 id="safety-h" className="psec__title">Community safety and police reports</h2>
          <p className="psec__dek">Police records alone cannot establish neighbourhood safety or your personal risk.</p>
        </div>
      </header>
      <div className="ppanel">
        <h3 className="ppanel__title">Crime Severity Index</h3>
        {record ? (
          <>
            <p className="ppanel__text">Police service area — {record.service}. Its boundaries may differ from the census municipality.</p>
            <dl className="pdl">
              <dt>2025</dt><dd>{record['2025'].toFixed(2)}</dd>
              <dt>2024</dt><dd>{record['2024'].toFixed(2)}</dd>
            </dl>
            <p className="ppanel__text">
              The index adjusts police-reported crime for population. It weights offences by severity
              using actual court sentences. Canada’s 2006 index is 100. Visitors and commuters can
              affect incident counts while only residents count toward the population.
            </p>
            {place.id === 'drumheller' && (
              <p className="ppanel__note">Statistics Canada reports that a substantial share of incidents occurred inside the local correctional facility.</p>
            )}
            <p className="ppanel__note">Reporting practices vary. Use caution for service areas with fewer than 5,000 residents.</p>
          </>
        ) : (
          <p className="ppanel__text">
            No separate municipal police figure verified for {place.name} in 2024 or 2025.
            We exclude rural detachment figures because their boundaries may differ.
          </p>
        )}
        <p><a href={url}>Statistics Canada table {table}</a> · Released July 22, 2026 · Checked December 12, 2026</p>
      </div>
    </section>
  );
}
