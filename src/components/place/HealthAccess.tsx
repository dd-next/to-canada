import snapshot from '../../data/health-access.json';
import type { Place } from '../../types/contract';
import { RegionalHealth } from './RegionalHealth';
import { ProfileSection } from './ProfileSection';
import './HealthAccess.css';

const measures = [
  ['provider', 'Have a regular health care provider'],
  ['difficulty', 'Had difficulty getting non-urgent primary care'],
  ['unmet', 'Had unmet health care needs'],
] as const;
const scans = ['CT', 'MRI'] as const;

export function SurveySource() {
  return <a href="https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1310096201">Statistics Canada 13-10-0962-01 · released Dec 19, 2025</a>;
}

export function WaitSource() {
  return <a href="https://www.cihi.ca/sites/default/files/document/wait-times-priority-province-canada-2008-2025-data-tables-en.xlsx">CIHI tables 1 and 2 · released Nov 26, 2026 (XLSX)</a>;
}

export function HealthAccess({ place, num, title, children }: { place: Place; num: string; title: string; children?: React.ReactNode }) {
  const name = place.geo.province.name;
  const code = place.province;
  const data = code === 'YT' || code === 'NT' || code === 'NU' ? null : snapshot[code];
  return (
    <ProfileSection id="health" num={num} title={title} dek={data
      ? `Health care across ${name}. These provincial figures can differ from local conditions in ${place.name}.`
      : `Health care in ${name}`}>
      <RegionalHealth place={place} />
      {!data ? (
        <div className="ppanel">
          <p>The adult care survey and the provincial CT and MRI wait tables exclude the territories. Neither provides a local estimate for {place.name}.</p>
          <p className="ppanel__note"><SurveySource /> · <WaitSource /></p>
        </div>
      ) : (
        <div className="ppeople">
          <div className="ppanel">
            <h3 className="ppanel__title">{name} · Access to care · 2024</h3>
            <p className="ppanel__text">Adults aged 18 and older reported whether they had a regular provider and any difficulty or unmet needs in the previous 12 months.</p>
            <table className="health-table" aria-label={`Adult care survey in ${name}, 2024`}>
              <thead><tr><th scope="col">Experience</th><th scope="col">Share</th><th scope="col">95% interval</th></tr></thead>
              <tbody>{measures.map(([key, label]) => {
                const { value, low, high } = data[key];
                return <tr key={key}><th scope="row">{label}</th><td>{value.toFixed(1)}%</td><td>{low.toFixed(1)}–{high.toFixed(1)}%</td></tr>;
              })}</tbody>
            </table>
            <p className="ppanel__note">A regular provider can be a specialist or another health professional. The estimated share without one was <strong>{(100 - data.provider.value).toFixed(1)}%</strong> (100% minus the published share). The 95% confidence interval shows the uncertainty in each survey estimate.</p>
            <p className="ppanel__note"><SurveySource /></p>
          </div>
          <div className="ppanel">
            <h3 className="ppanel__title">{name} · Scan waits · Apr–Sep 2025</h3>
            {data.CT || data.MRI ? (
              <>
                <p className="ppanel__text">Days from receipt of the order to the completed scan. Half of patients had their scan by the median wait and 9 in 10 by the 90th percentile.</p>
                <table className="health-table" aria-label={`Scan waits in days in ${name}, April to September 2025`}>
                  <thead><tr><th scope="col">Scan</th><th scope="col">Median</th><th scope="col">90th percentile</th></tr></thead>
                  <tbody>{scans.map(scan => {
                    const wait = data[scan];
                    return <tr key={scan}><th scope="row">{scan}</th>{wait
                      ? <><td>{wait.median} days</td><td>{wait.p90} days</td></>
                      : <td colSpan={2}>Unavailable</td>}</tr>;
                  })}</tbody>
                </table>
                <div className="ppanel__note">
                  <p>CIHI’s standard covers adult diagnostic scans and excludes emergencies and routine follow-ups. Coverage varies by province.</p>
                  {scans.map(scan => data[scan]?.exception && <p key={scan}><strong>{scan}</strong> · {data[scan].exception}</p>)}
                </div>
              </>
            ) : <p className="ppanel__text">CIHI lists both CT and MRI wait times as unavailable for {name} in this period.</p>}
            <p className="ppanel__note"><WaitSource /></p>
          </div>
        </div>
      )}
      {children}
    </ProfileSection>
  );
}
