import { useMemo, useState } from 'react';
import { useCore } from '../../data/core';
import { automation, checkLabels, citationLabels, geography, type Citation } from './checks';
import type { GeoLevel, SourceCheck, SourceRecord } from '../../types/contract';
import { formatDate, formatPeriodText, plural } from '../../lib/format';
import { Badge } from '../ui/Badge';
import { Disclosure } from '../ui/Disclosure';

/** Group key: publisher without a trailing parenthetical acronym. */
const groupKey = (s: SourceRecord) => s.publisher.replace(/\s*\([^)]*\)\s*$/, '').trim();

const STATUS: Record<NonNullable<SourceRecord['status']>, string> = {
  ok: 'Source read',
  stale_snapshot: 'Older snapshot',
  partial: 'Partial download',
  failed: 'Download failed',
};

function SourceItem({ s, check, citation, area }: {
  s: SourceRecord; check?: SourceCheck; citation?: Citation; area: string;
}) {
  const status = s.status ?? 'ok';
  const good = citation?.lastGood?.url === s.url ? citation.lastGood.checkedAt : null;
  const method = s.id.startsWith('quebec-city-profile-')
    ? 'Read the neighbourhood highlights from the official profile PDF.'
    : 'Read the cited guidance or reference document. No numerical estimate was derived.';
  return (
    <article className="src" id={s.id} tabIndex={-1}>
      <header className="src__head">
        <h4 className="src__title">
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="link">
            {s.title}
          </a>
        </h4>
        <Badge variant={status === 'ok' ? 'sourced' : 'caution'} title={STATUS[status]}>{STATUS[status]}</Badge>
      </header>
      {s.referral?.url.startsWith('https://') && (
        <p><a href={s.referral.url} target="_blank" rel="noopener noreferrer" className="link">{s.referral.label}</a></p>
      )}
      <dl className="src__dl">
        {s.tableId && (
          <div>
            <dt className="label">Table</dt>
            <dd>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="mono">
                {s.tableId}
              </a>
            </dd>
          </div>
        )}
        <div>
          <dt className="label">Geography</dt>
          <dd>{area}</dd>
        </div>
        <div>
          <dt className="label">Reference period</dt>
          <dd>{s.referencePeriod ? formatPeriodText(s.referencePeriod) : 'Not specified'}</dd>
        </div>
        <div>
          <dt className="label">Released</dt>
          <dd>{s.releaseDate ? formatDate(s.releaseDate) : 'Not recorded'}</dd>
        </div>
        <div>
          <dt className="label">{status === 'partial' && s.id.startsWith('reg-') ? 'Review record' : 'Retrieved'}</dt>
          <dd>{formatDate(s.retrievedAt)}</dd>
        </div>
        <div>
          <dt className="label">Last successful release check</dt>
          <dd>{check?.lastSuccessfulCheckAt ? formatDate(check.lastSuccessfulCheckAt) : 'Not recorded'}</dd>
        </div>
        <div>
          <dt className="label">Update method</dt>
          <dd>{automation(s, check)}</dd>
        </div>
        <div>
          <dt className="label">Licence</dt>
          <dd>{s.licence}</dd>
        </div>
      </dl>
      {check && <p className="src__result">
        <strong>{checkLabels[check.status]}</strong>
        {check.status !== 'manual_update_required' && check.status !== 'static' && <> · Attempted {formatDate(check.checkedAt)}</>}
        {(check.status === 'unknown' || check.status === 'failed' || check.status === 'newer_available' || check.comparisonUrl) && <> · {check.note}</>}
        {check.comparisonUrl?.startsWith('https://www150.statcan.gc.ca/') && <> <a href={check.comparisonUrl} className="link">{check.comparisonTitle}</a></>}
      </p>}
      {citation && <p className="src__result">
        <strong>{citationLabels[citation.status]}</strong> · Attempted {formatDate(citation.checkedAt)}
        {citation.error && <> · {citation.error}</>}
        {' · '}Last readable copy {good ? formatDate(good) : 'not recorded'}
      </p>}
      <Disclosure summary="What we did with it" variant="rule">
          <div className="src__more">
            {!s.transformations?.length && <p>{method}</p>}
            {!s.notes?.length && <p>Coverage is limited to the cited edition and geography. Confirm later revisions with the publisher.</p>}
            {s.transformations && s.transformations.length > 0 && (
              <>
                <h5 className="label">Transformations</h5>
                <ul>
                  {s.transformations.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </>
            )}
            {s.notes && s.notes.length > 0 && (
              <>
                <h5 className="label">Notes and limits</h5>
                <ul>
                  {s.notes.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </>
            )}
            {s.attribution && <p className="src__attr">{s.attribution}</p>}
            {s.downloadUrl && (
              <p className="src__attr">
                Data endpoint: <span className="mono src__url">{s.downloadUrl}</span>
              </p>
            )}
          </div>
      </Disclosure>
    </article>
  );
}

export function SourceRegistry({ sources, checks, citations }: {
  sources: SourceRecord[]; checks?: SourceCheck[]; citations?: Record<string, Citation>;
}) {
  const { observations } = useCore();
  const [term, setTerm] = useState('');
  const [filter, setFilter] = useState('all');
  const byId = useMemo(() => new Map(checks?.map(c => [c.sourceId, c])), [checks]);
  const levels = useMemo(() => {
    const result = new Map<string, Set<GeoLevel>>();
    for (const o of observations) {
      if (o.value === null) continue;
      const set = result.get(o.sourceId) ?? new Set<GeoLevel>();
      set.add(o.geo.level);
      result.set(o.sourceId, set);
    }
    return result;
  }, [observations]);
  const pages = useMemo(() => new Map(sources.map(s => [s.id, citations?.[s.id]?.url === s.url ? citations[s.id] : undefined])), [sources, citations]);
  const counts = [...pages.values()].filter(c => c !== undefined);
  const groups = useMemo(() => {
    const m = new Map<string, SourceRecord[]>();
    for (const s of sources) {
      const status = byId.get(s.id)?.status;
      const citation = pages.get(s.id);
      if (term.trim() && ![s.title, s.id, s.publisher, s.tableId].join(' ').toLowerCase().includes(term.trim().toLowerCase())) continue;
      if (filter === 'manual' && status !== 'manual_update_required') continue;
      if (filter === 'issues' && status !== 'unknown' && status !== 'failed' && status !== 'newer_available') continue;
      if (filter === 'unavailable' && citation?.status !== 'unavailable') continue;
      if (filter === 'changed' && citation?.status !== 'changed') continue;
      const k = groupKey(s);
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([name, items]) => ({ name, items: items.sort((a, b) => a.title.localeCompare(b.title)) }));
  }, [sources, byId, pages, term, filter]);
  return (
    <div className="srcgroups">
      <div className="srcfilters">
        <label>Find a source
          <input type="search" value={term} placeholder="Publisher, title or table number" onChange={e => setTerm(e.target.value)} />
        </label>
        <label>Check status
          <select value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="all">All sources</option>
            <option value="issues">Release alerts and failures</option>
            <option value="manual">Manual reviews</option>
            <option value="changed">Changed citations ({counts.filter(c => c.status === 'changed').length})</option>
            <option value="unavailable">Unreadable citations ({counts.filter(c => c.status === 'unavailable').length})</option>
          </select>
        </label>
        <button type="button" className="link" onClick={() => { setTerm(''); setFilter('all'); }}>Clear filters</button>
        <p role="status">{plural(groups.reduce((n, g) => n + g.items.length, 0), 'source')} shown</p>
      </div>
      {groups.map((g) => (
        <section key={g.name} className="srcgroup" aria-label={g.name}>
          <h3 className="srcgroup__name">
            {g.name} <span className="imm__n num">{plural(g.items.length, 'source')}</span>
          </h3>
          <div className="srcgroup__items">
            {g.items.map((s) => (
              <SourceItem key={s.id} s={s} check={byId.get(s.id)} citation={pages.get(s.id)} area={s.geographyLabel ?? geography(s.id, levels.get(s.id))} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
