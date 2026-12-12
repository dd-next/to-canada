import { Link } from 'react-router-dom';
import { useJSON } from '../../data/useJSON';
import { formatNumber } from '../../lib/format';
import type { Occupation, Place } from '../../types/contract';
import type { DetailedFields, ListedField } from '../../types/study';
import { SourceNote } from '../ui/SourceNote';

type Pair = DetailedFields['pairs'][number];

function estimate([, , count, low, high]: Pair) {
  return <span className="study-version">{formatNumber(count)} people
    {low != null && high != null && <> · 95% confidence interval {formatNumber(low)}–{formatNumber(high)}</>}
  </span>;
}

function leading(table: DetailedFields, axis: 0 | 1, code: string) {
  const other = axis === 0 ? 1 : 0;
  return table.pairs.filter(row => row[axis] === code)
    .sort((a, b) => b[2] - a[2] || a[other].localeCompare(b[other]))
    .slice(0, table.limit);
}

export function FieldLinks({ noc, place, fields, compact }: {
  noc: string; place?: Place | null; fields?: ListedField[]; compact: boolean;
}) {
  const feed = useJSON<DetailedFields>('study/detailed-fields.json');
  if (feed.loading) return <p role="status">Loading detailed Census fields…</p>;
  if (!feed.data) return <p role="status">Detailed Census fields are unavailable.</p>;
  const data = feed.data;
  const rows = leading(data, 0, noc);
  if (!rows.length) return null;
  const context = new URLSearchParams({ noc });
  if (place) context.set('place', place.id);
  const job = '/jobs/occupation/' + noc + (place ? '?place=' + place.id : '');
  return <section className="study-guidance">
    <h4 className="h3">Leading four-digit fields · all credentials</h4>
    <p>Up to {data.limit} fields with at least {data.minimumCount} people. These national counts cannot tell you which specific program someone took. A field alone does not guarantee employment, licensing or a PGWP.</p>
    <ol className="study-campus-flows">{rows.slice(0, compact ? 2 : data.limit).map(row => {
      const code = row[1];
      const title = code + ' · ' + data.fields[code];
      const found = fields?.some(f => f.subseries?.code === code);
      return <li key={code}>
        {found || compact ? <Link to={'/study/fields?' + context + '&q=' + code + '#fields-table'}>{title}</Link> : title}
        <br />{estimate(row)}
        {fields && !found && <small>No six-digit IRCC class linked to this Census field.</small>}
      </li>;
    })}</ol>
    <div className="study-actions">
      <Link to={job + '#licensing'}>Licensing{place ? ' in ' + place.province : ' by province'}</Link>
      <Link to={job + '#wages'}>Occupation wages</Link>
      <Link to={'/immigration/study?' + context}>PGWP school listings{place ? ' in ' + place.name : ''}</Link>
    </div>
    <SourceNote sourceId={data.sourceId} period="2021" />
  </section>;
}

export function RelatedOccupations({ field, occupations, place }: {
  field: string; occupations: Occupation[]; place?: Place;
}) {
  const feed = useJSON<DetailedFields>('study/detailed-fields.json');
  if (feed.loading) return <p role="status">Loading related occupations…</p>;
  const table = feed.data;
  if (!table) return <p role="status">Related occupations are unavailable.</p>;
  const rows = leading(table, 1, field);
  if (!rows.length) return <p>No published occupation reaches the display threshold for this field.</p>;
  return <section className="study-guidance">
    <h3 className="h3">Occupations reported for CIP {field}</h3>
    <p>2021 Census · Canada · ages 25–64 who worked between January 2020 and May 2021. Up to {table.limit} occupations with at least {table.minimumCount} people whose highest credential was in this four-digit field. The counts cover the entire field across qualifications. They do not predict employment after a specific program.</p>
    <ol className="study-campus-flows">{rows.map(row => {
      const n = row[0];
      const url = '/jobs/occupation/' + n + (place ? '?place=' + place.id : '');
      return <li key={n}><Link to={url}>{n} · {occupations.find(o => o.noc === n)?.title}</Link>
        {' · '}<Link to={url + '#licensing'}>Licensing</Link><br />{estimate(row)}</li>;
    })}</ol>
    <SourceNote sourceId={table.sourceId} period="2021" />
  </section>;
}
