import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChartRenderer } from '../../charts';
import type { ChartSpec, Place } from '../../types/contract';
import { formatNumber } from '../../lib/format';
import {
  national, safetyIndices, safetyRegions, safetyServiceId, safetySourceId, safetyYear,
  safetyTableId, safetyYears, undercount, type SafetySeries,
} from '../../data/safety';
import services from '../../data/police-services.json';
import { Button } from '../ui/Button';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Select } from '../ui/Select';
import { ProfileSection } from './ProfileSection';
import './MunicipalSafety.css';

const byId: Record<string, (SafetySeries & { table: string }) | undefined> = services;
const caveats: Record<string, string> = {
  '2021A002548715': 'A substantial share of reported incidents occurred inside the local correctional facility.',
  '2021A002547756': 'Northern Saskatchewan rural policing boundaries changed in 2023. Earlier observations are excluded.',
  '2021A002535299': 'Thunder Bay Police changed recording practices in 2024 and added online reporting for some offences in 2025.',
  '2021A002562007': 'Statistics Canada highlights an increase in recorded trafficking incidents in Cambridge Bay in 2025.',
  '2021A003513310': 'Statistics Canada estimated some Saint John Police reports for November and December 2020.',
  '2021A002513027': 'Statistics Canada estimated some Saint John Police reports for November and December 2020.',
  '2021A003559933': 'The timing of postal seizure reports affected Vancouver’s 2020 data.',
  '2021A003524462': 'Fewer postal seizures during the pandemic affected Montréal’s 2020 data.',
};

export function policeService(place: Place) {
  const dguid = safetyServiceId(place);
  const data = dguid && byId[dguid];
  return dguid && data ? { dguid, data, label: 'Police service area · ' + data.name } : null;
}

export function MunicipalSafety({ place, num }: { place: Place; num: string }) {
  const { metro, province, part } = safetyRegions(place);
  const service = policeService(place);
  const [active, setActive] = useState(metro ? 'metro' : 'province');
  const [index, setIndex] = useState('csi');
  const heading = useRef<HTMLHeadingElement>(null);
  const area = { metro, province, part, service }[active] ?? province;
  const selected = safetyIndices.findIndex(i => i.id === index);
  const warning = undercount(area.dguid);
  const options = [
    ...(metro ? [{ value: 'metro', label: 'Full policing CMA' }] : []),
    ...(part ? [{ value: 'part', label: place.province + ' part of policing CMA' }] : []),
    { value: 'province', label: Number(place.geo.province.id) >= 60 ? 'Territory' : 'Province' },
    ...(service ? [{ value: 'service', label: 'Police service area' }] : []),
  ];
  const points = (series: SafetySeries) => safetyYears.map((year, i) => ({
    x: String(year), y: series.points[i][selected],
  }));
  const spec: ChartSpec = {
    id: 'crime-history', type: 'line', unit: 'index', title: safetyIndices[selected].name,
    subtitle: safetyYears[0] + '–' + safetyYear,
    series: [
      { id: area.dguid, label: active === 'service' ? 'Police service area' : area.label, points: points(area.data) },
      { id: 'canada', label: 'Canada', points: points(national) },
    ],
    sourceIds: [safetySourceId(), ...(active === 'service' && service ? [safetySourceId(service.data.table)] : [])],
  };

  return (
    <ProfileSection id="community-safety" num={num} title="Community Safety"
      dek="Police reports describe recorded offences across an area. They cannot establish your personal risk or the safety of a neighbourhood.">
      <div className="pclimate safety">
        <div className="ppanel">
          {options.length > 1 && <Select label="Reporting area" value={active} options={options} onChange={setActive} />}
          <h3 ref={heading} tabIndex={-1} className="ppanel__title" aria-live="polite">{area.label}</h3>
          <p className="ppanel__note">
            {active === 'service' ? 'This series covers the service named above. Its boundaries may extend beyond the municipality or cover only part of it.'
              : active === 'province' ? `This value covers all of ${place.geo.province.name}. Local conditions in ${place.name} can differ.`
              : 'A policing census metropolitan area (CMA) follows police reporting boundaries, which can differ from census and municipal boundaries.'}
            {active === 'metro' && part && ' Ottawa and Gatineau share this value. Choose a provincial part for a narrower view.'}
          </p>
          {(warning || caveats[area.dguid]) && <p className="ppanel__note"><strong>Use with caution.</strong> {warning} {caveats[area.dguid]}</p>}
          <SegmentedControl label="Crime severity trend" value={index} onChange={setIndex} block
            options={safetyIndices.map(i => ({ value: i.id, label: i.option, title: i.name }))} />
          <ChartRenderer spec={spec} periodType="year" linkPlaces={false} titleLevel={4} height={236} />
          {(active === 'metro' || active === 'province') && <Link className="link" to={`/?metric=${index}_${active}&place=${place.id}`}>
            Map {safetyIndices[selected].short} by {active === 'metro' ? 'policing CMA' : 'province or territory'} →
          </Link>}
        </div>
        <div className="pclimate__side">
          <div className="ppanel">
            <h3 className="ppanel__title">{safetyYear} compared with Canada</h3>
            <p className="ppanel__note">{area.label}</p>
            <dl className="safety__figures">
              {safetyIndices.map(({ option, id }, i) => {
                const delta = area.data.change[i];
                return (
                  <div key={id}>
                    <dt>{option} CSI</dt>
                    <dd className="num">{formatNumber(area.data.points.at(-1)![i], 2)}</dd>
                    <dd className="ppanel__note">
                      {delta == null ? 'Change unavailable' : formatNumber(delta, 2, { signed: true }) + '% since ' + (safetyYear - 1)}
                      {' · Canada '}{formatNumber(national.points.at(-1)![i], 2)}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <p className="ppanel__text">
              The Crime Severity Index (CSI) weights offences using court sentences and adjusts for resident population.
              Canada in 2006 is the base of 100. Visitors, tourism and commuting can increase reports without increasing the resident count.
              Local recording practices vary.
            </p>
            <p className="ppanel__note">
              Statistics Canada updated offence weights for 2021 onward. Canada’s 2025 figures may omit some RCMP national security incidents.
              {metro ? '' : ' No matching policing CMA series is available for this profile.'}
              {' '}<Link to="/sources#community-safety">Methods and limits</Link>
            </p>
          </div>
          <div className="ppanel">
            <h3 className="ppanel__title">Police service area</h3>
            {service ? <>
              <p className="ppanel__text">{service.data.name}</p>
              {(undercount(service.dguid) || caveats[service.dguid]) &&
                <p className="ppanel__note">{undercount(service.dguid)} {caveats[service.dguid]}</p>}
              <p className="ppanel__note">
                Overall CSI · {safetyYear} <strong>{formatNumber(service.data.points.at(-1)![0], 2)}</strong>
                {' · '}{safetyYear - 1} <strong>{formatNumber(service.data.points.at(-2)![0], 2)}</strong>.
                {' '}These figures apply only to this service area. Interpret populations under 5,000 with caution.
                {service.data.name.includes(', rural [') && ' This rural detachment may serve a wider area. No separate municipal value is shown.'}
              </p>
              {active !== 'service' && <Button size="sm" onClick={() => {
                setActive('service');
                heading.current?.focus({ preventScroll: true });
                heading.current?.scrollIntoView({ block: 'center' });
              }}>
                View police service trend
              </Button>}
              <a className="link" href={'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=' + service.data.table + '01'}>
                Statistics Canada {safetyTableId(service.data.table)}
              </a>
            </> : <p className="ppanel__text">No separate service series verified here for {place.name}. Statistics Canada withholds CSI for services covering fewer than 1,000 residents.</p>}
          </div>
        </div>
      </div>
    </ProfileSection>
  );
}
