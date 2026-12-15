import { useState } from 'react';
import { useCore } from '../../data/core';
import { useJSON } from '../../data/useJSON';
import { englishGeoName, formatDate, formatPeriod, formatValue, plural, qualityNotes } from '../../lib/format';
import type { Flag, Unit } from '../../types/contract';
import { Disclosure } from '../ui/Disclosure';

interface Change {
  placeId: string;
  metricId: string;
  sourceId: string;
  area: string;
  unit: Unit;
  previous: number;
  previousPeriod: string;
  value: number;
  period: string;
  flags: Flag[];
}

export function IndicatorHistory() {
  const { places, metrics, metricById, placeById, sourceById } = useCore();
  const [open, setOpen] = useState(false);
  const [placeId, setPlace] = useState('');
  const [metricId, setMetric] = useState('');
  const [limit, setLimit] = useState(10);
  const history = useJSON<{ observedAt: string; changes: Change[] }[]>(open ? 'indicator-history.json' : null);
  const rows = (history.data ?? []).flatMap(batch =>
    batch.changes.map(change => ({ ...change, date: batch.observedAt })));
  const placeIds = new Set(rows.map(r => r.placeId));
  const metricIds = new Set(rows.map(r => r.metricId));
  const filtered = rows.filter(r => (!placeId || r.placeId === placeId) && (!metricId || r.metricId === metricId));
  return (
    <div id="indicator-history">
      <Disclosure summary="Indicator history between weekly snapshots" open={open} onOpenChange={setOpen}>
        <p className="src__result">
          This log shows changed values for the same source and geography across the last 52 weekly updates with changes.
          Dates mark when we observed the change. When both periods match, the publisher or pipeline revised an earlier value.
          New, missing and withheld observations are excluded. A wider region may supply figures for several places.
        </p>
        {history.loading && <p role="status">Loading indicator history…</p>}
        {history.error && <p role="status">The history could not be loaded. Snapshot dates are still available above.</p>}
        {history.data && <>
          <div className="srcfilters">
            <label>Place in history
              <select value={placeId} onChange={e => { setPlace(e.target.value); setLimit(10); }}>
                <option value="">All places</option>
                {places.filter(p => placeIds.has(p.id)).sort((a, b) => a.name.localeCompare(b.name))
                  .map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label>Indicator in history
              <select value={metricId} onChange={e => { setMetric(e.target.value); setLimit(10); }}>
                <option value="">All indicators</option>
                {metrics.filter(m => metricIds.has(m.id)).map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <p role="status">{plural(filtered.length, 'change')}</p>
          </div>
          <ul className="source-checks__list">
            {filtered.slice(0, limit).map(row => {
              const metric = metricById.get(row.metricId);
              const notes = qualityNotes(row.flags);
              if (row.flags.includes('rounded')) notes.push('Rounded by the publisher');
              return <li key={[row.date, row.placeId, row.metricId].join('/')}>
                <strong>{placeById.get(row.placeId)?.name ?? row.placeId} · {metric?.label ?? row.metricId}</strong>
                <p>{formatPeriod(row.previousPeriod, metric?.periodType)} · {formatValue(row.previous, row.unit, metric?.decimals)}
                  {' → '}{formatPeriod(row.period, metric?.periodType)} · {formatValue(row.value, row.unit, metric?.decimals)}</p>
                <p>Observed {formatDate(row.date)} · {englishGeoName(row.area)} · {sourceById.has(row.sourceId)
                  ? <a href={'#' + row.sourceId} className="link">{row.sourceId}</a> : row.sourceId}</p>
                {notes.length > 0 && <p>{notes.join(' · ')}</p>}
              </li>;
            })}
          </ul>
          {limit < filtered.length && <button className="link" type="button" onClick={() => setLimit(n => n + 20)}>Show more changes</button>}
        </>}
      </Disclosure>
    </div>
  );
}
