import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useJSON } from '../../data/useJSON';
import { formatDate } from '../../lib/format';
import { occupationProfilePath } from '../../lib/occupationLinks';
import { PROVINCES } from '../../lib/places';
import { isReviewDue, requirementLabel, STATUS_LABEL } from '../../lib/regulation';
import type { ProvinceCode } from '../../types/contract';
import type { RegulationTable } from '../../types/regulation';
import { Select } from '../ui/Select';
import '../../styles/licensing.css';

interface Props {
  province?: ProvinceCode | null;
  placeId?: string | null;
  noc?: string | null;
}

/** Without a selected occupation, wait for explicit intent before requesting the directory. */
export function LicensingLookup(props: Props) {
  const [opened, setOpened] = useState(false);
  const active = Boolean(props.noc) || opened;
  const { data, error } = useJSON<RegulationTable>(active ? 'regulation.json' : null);
  const content = data ? <Lookup key={props.noc} {...props} table={data} /> :
    <p role="status">{error ? 'Licensing information is unavailable. Try again later.' : 'Loading licensing information…'}</p>;
  return <div className="lic-lookup">
    {props.noc ? <><h3 className="h3">Professional licensing</h3>{content}</> :
      <details onToggle={e => { if (e.currentTarget.open) setOpened(true); }}>
        <summary>Check professional licensing{props.province ? ' in ' + PROVINCES[props.province].name : ''}</summary>
        {active && content}
      </details>}
  </div>;
}

function Lookup({ province, placeId, noc, table }: Props & { table: RegulationTable }) {
  const [selected, choose] = useState(noc ?? '');
  const [region, changeRegion] = useState('');
  const code = province || region;
  const entries = table.occupations.map(o => ({
    value: o.noc, label: (o.variantLabel ?? o.title ?? o.group) + ' · ' + o.noc,
  })).sort((a, b) => a.label.localeCompare(b.label));
  const entry = table.occupations.find(o => o.noc === selected);
  const record = table.records.find(r => r.noc === selected && r.jurisdiction === code && r.variant === entry?.variant);
  const place = province && placeId ? placeId : null;
  const href = occupationProfilePath(selected, place) + (!place && code ? '?jurisdiction=' + code : '') + '#licensing';
  return <div className="lic-lookup__body">
    <p>Check the rules where you plan to work. A course, study permit or work permit alone does not qualify you for a regulated profession.</p>
    <div className="lic-lookup__controls">
      <Select label="Licensing by occupation" value={selected} onChange={choose}
        options={[{ value: '', label: 'Select an occupation' }, ...(selected && !entry ? [{ value: selected, label: 'NOC ' + selected }] : []), ...entries]} />
      {!province && <Select label="Province or territory" value={region} onChange={changeRegion}
        options={[{ value: '', label: 'All jurisdictions' }, ...table.jurisdictions.map(value => ({ value, label: PROVINCES[value].name }))]} />}
    </div>
    <div aria-live="polite">
      {entry && <p><strong>{entry.group} · NOC {entry.noc}</strong></p>}
      {record && <p>{PROVINCES[record.jurisdiction].name} · {STATUS_LABEL[record.status]}
        {record.requirement && <> · {requirementLabel(table, record)}</>}
        {record.regulator && <> · <a className="link" href={record.regulator.url}>{record.regulator.name}</a></>}
        {' · '}{record.sourceRead ? 'Reviewed' : 'Attempted'} {formatDate(record.lastChecked)}
        {isReviewDue(record.lastChecked) && ' · Review due'}</p>}
      {selected && (!entry || (code && (!record || record.status === 'unknown'))) &&
        <p>Requirements are unconfirmed. Check with the local authority before working.</p>}
      {selected && <Link className="link" to={href}>View licensing, international credentials and official sources →</Link>}
    </div>
  </div>;
}
