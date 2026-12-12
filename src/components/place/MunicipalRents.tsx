import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import snapshot from '../../data/municipal-rents.json';
import { formatCAD, formatDate, formatNumber, formatPercent, formatPeriod } from '../../lib/format';
import type { Observation, Place } from '../../types/contract';
import { surveyBudgetTarget } from './data';
import './MunicipalRents.css';

type Cell = { value: number | null; quality: string };
type Survey = {
  centre: string;
  province: string;
  censusDguid: string;
  coverage?: string;
  units: number;
  stock: Record<string, Cell>;
  vacancy: Cell;
  asking?: Record<string, Cell>;
  turnover2br?: { changed: Cell; unchanged: Cell };
};
const surveys: Partial<Record<string, Survey>> = snapshot.byCsd;
const { cmhc, asking, geography } = snapshot;
const files: Record<string, { url: string; retrieved: string }> = cmhc.files;
const apartments = { studio: 'Studio', '1br': '1 bedroom', '2br': '2 bedrooms', '3br': '3+ bedrooms' };
const listings = {
  room: 'Room in shared housing', studio: 'Studio apartment',
  '1br': '1-bedroom apartment', '2br': '2-bedroom apartment', '3br': '3+ bedroom apartment',
  house_2br: '2-bedroom house', house_3br: '3+ bedroom house',
};
const localHousing: Partial<Record<string, [string, string]>> = {
  tofino: ['Tofino Housing Corporation · non-market rentals', 'https://tofinohousingcorp.ca/rental'],
  ucluelet: ['District of Ucluelet · secondary suites', 'https://ucluelet.ca/business-development/planning-building/housing/'],
  whistler: ['Whistler Housing Authority · income-based rental calculator', 'https://whistlerhousing.ca/pages/rental-rate-calculator'],
  banff: ['Town of Banff · renting and staff accommodation', 'https://banff.ca/960/Housing'],
};

function Estimate({ cell, rate = false }: { cell: Cell; rate?: boolean }) {
  if (cell.value == null) return <dd>{cell.quality === '**' ? 'Suppressed' : 'Unavailable'}</dd>;
  return (
    <dd>
      {rate ? formatPercent(cell.value) : formatCAD(cell.value)}
      {(cell.quality === 'd' || cell.quality === 'E') && <strong>Use with caution</strong>}
    </dd>
  );
}

function RentList({ labels, rents }: { labels: Record<string, string>; rents: Record<string, Cell> }) {
  return (
    <dl>
      {Object.entries(labels).map(([key, label]) => (
        <Fragment key={key}><dt>{label}</dt><Estimate cell={rents[key]} /></Fragment>
      ))}
    </dl>
  );
}

function SurveyPanels({ row }: { row: Survey }) {
  const file = files[row.province];
  const month = formatPeriod(cmhc.period);
  const suppressed = row.vacancy.value == null && Object.values(row.stock).every(cell => cell.value == null);
  return (
    <div className="municipal-rents__columns">
      {row.asking && (
        <div className="ppanel">
          <h3 className="ppanel__title">Average asking rent · {formatPeriod(asking.period)}</h3>
          <p className="ppanel__text">These experimental estimates show what landlords advertised online. Signed leases can differ.</p>
          <RentList labels={listings} rents={row.asking} />
          <p className="ppanel__note">
            <a href={asking.url}>Statistics Canada · 46-10-0092-01</a> · Released {formatDate(asking.released)} · Retrieved {formatDate(asking.retrieved)}
          </p>
        </div>
      )}
      <div className="ppanel">
        <h3 className="ppanel__title">Rental apartments · {month}</h3>
        <p className="ppanel__text">
          CMHC covers privately initiated rental buildings with at least three apartments.
          {suppressed ? ' CMHC suppressed all rent and vacancy estimates for this area.' :
            ' The average includes rents paid by current tenants and rents for vacant units.'}
        </p>
        {!suppressed && <div className="municipal-rents__prices">
          <RentList labels={{ ...apartments, total: 'All sizes' }} rents={row.stock} />
          <dl>
            <dt>Vacancy rate · all sizes</dt><Estimate cell={row.vacancy} rate />
          </dl>
        </div>}
        <p className="ppanel__note">
          {row.units ? <>CMHC identified {formatNumber(row.units)} eligible apartments, including occupied homes.</> :
            'CMHC counted no eligible apartments. Other types of rental housing may be available.'}
          {!row.asking && ' No verified asking rent is available here.'}
        </p>
        <p className="ppanel__note">
          <a href={file.url}>CMHC · {row.province} tables 1.1.1–1.1.3 (XLSX)</a> · Released {formatDate(cmhc.released)} · Retrieved {formatDate(file.retrieved)}
        </p>
      </div>
      {row.turnover2br && (
        <div className="ppanel">
          <h3 className="ppanel__title">Two-bedroom turnover · {month}</h3>
          <p className="ppanel__text">
            CMHC separates average two-bedroom apartment rents by whether the tenants changed in the previous 12 months.
          </p>
          <dl>
            <dt>New tenants</dt><Estimate cell={row.turnover2br.changed} />
            <dt>Same tenants</dt><Estimate cell={row.turnover2br.unchanged} />
          </dl>
          <p className="ppanel__note">The two groups can include different buildings. Their averages cannot predict what one lease will cost.</p>
          <p className="ppanel__note">
            <a href={cmhc.files.CA.url}>CMHC · Canada table 6.0 (XLSX)</a> · Released {formatDate(cmhc.released)} · Retrieved {formatDate(cmhc.files.CA.retrieved)}
          </p>
        </div>
      )}
    </div>
  );
}

export function MunicipalRents({ place, observations }: { place: Place; observations?: Map<string, Observation> }) {
  const survey = surveyBudgetTarget(place.id, observations);
  const row = surveys[place.geo.principalCsd?.id ?? ''];
  const local = localHousing[place.id];
  const regional = row?.censusDguid.startsWith('2021S050');
  return (
    <section className="psec municipal-rents" id="rents" aria-labelledby="rents-h">
      <header className="psec__head">
        <div className="psec__titles">
          <h2 className="psec__title" id="rents-h">Rent and vacancy</h2>
          {row && <p className="psec__dek">
            <strong>{row.centre}{row.coverage && ` · ${row.coverage}`}</strong> · {regional
              ? <>The {row.censusDguid.startsWith('2021S0503') ? 'census metropolitan area' : 'census agglomeration'} can extend beyond municipal boundaries.</>
              : 'Municipal survey area.'}
            {row.coverage && ' CMHC reports the Quebec portion separately.'}
            {' '}Rents are monthly averages in CAD.
            {row.asking && ' The surveys cover different periods and properties.'}
          </p>}
        </div>
      </header>
      {row ? <SurveyPanels row={row} /> : (
        <p className="ppanel__text">
          No matching rent or vacancy benchmark verified for {place.name} in the{' '}
          <a href={cmhc.url}>{formatPeriod(cmhc.period)} CMHC survey</a> or{' '}
          <a href={asking.url}>{formatPeriod(asking.period)} Statistics Canada listings</a>.
          Check local listings for the unit size you need and confirm which utilities are included.
        </p>
      )}
      {survey && <p className="ppanel__note">
        <Link className="link" to={survey.href}>
          Plan a budget with the CMHC average · {apartments[survey.unit]} →
        </Link>
      </p>}
      {regional && <p className="ppanel__note">
        <a href={geography.url}>Statistics Canada · 2021 census area membership</a> · Retrieved {formatDate(geography.retrieved)}
      </p>}
      {local && <p className="ppanel__note"><a href={local[1]}>{local[0]}</a> · Checked Dec 12, 2026</p>}
    </section>
  );
}
