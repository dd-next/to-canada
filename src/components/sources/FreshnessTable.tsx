import type { FreshnessEntry, RefreshStatus, SourceCheck, SourceRecord } from '../../types/contract';
import { checkLabels } from './checks';
import { useCore } from '../../data/core';
import { formatDate, formatPeriod, formatPopulationPeriod } from '../../lib/format';
import tlac from '../../../pipeline/study/tlac-source.json';

/** One row per data family: newest period in the snapshot, the publisher's release date and when we retrieved it. */
export function FreshnessTable({ entries }: { entries: FreshnessEntry[] }) {
  return (
    <div className="fresh" role="table" aria-label="Data freshness by family">
      <div className="fresh__row fresh__row--head" role="row">
        <span role="columnheader">Data</span>
        <span role="columnheader">Latest period</span>
        <span role="columnheader">Released</span>
        <span role="columnheader">Retrieved</span>
      </div>
      {entries.map((f) => (
        <div className="fresh__row" role="row" key={f.id}>
          <span className="fresh__label" role="cell">
            <a href={`#${f.sourceId}`} className="link">
              {f.label}
            </a>
          </span>
          <span className="fresh__period num" role="cell" data-label="Latest period">
            {f.id === 'population-estimates' ? formatPopulationPeriod(f.latestPeriod) : formatPeriod(f.latestPeriod, f.periodType)}
          </span>
          <span role="cell" data-label="Released">
            {f.releaseDate ? formatDate(f.releaseDate) : 'Not published / unknown'}
          </span>
          <span role="cell" data-label="Retrieved">
            {formatDate(f.retrievedAt)}
          </span>
        </div>
      ))}
    </div>
  );
}

function incidentLink(source: SourceRecord, url?: string): string | undefined {
  if (source.id === tlac.id && url) {
    if (url === tlac.surveyUrl) return tlac.surveyUrl;
    // The guide reader accepts only this official document series with a numeric version.
    if (url.startsWith(tlac.guideUrlPrefix) && /^\d+$/.test(url.slice(tlac.guideUrlPrefix.length))) return url;
  }
  if (url === source.downloadUrl && url?.startsWith('https://')) return source.downloadUrl;
  return source.url.startsWith('https://') ? source.url : undefined;
}

/** Check times describe publisher probes, never the age of the values themselves. */
export function SourceChecks({ entries, refresh }: { entries: SourceCheck[]; refresh?: RefreshStatus }) {
  const { sourceById } = useCore();
  const issues = entries.filter((entry) => !['current', 'static', 'manual_update_required'].includes(entry.status));
  const manual = entries.filter((entry) => entry.status === 'manual_update_required').length;
  const reported = new Set(entries.map((entry) => entry.sourceId));
  const missing = [...sourceById.values()].filter((source) => !reported.has(source.id));
  return (
    <div className="source-checks">
      <h3 className="h3">Publisher checks and update issues</h3>
      <p>Automatic checks compare supported releases. Fixed editions can still receive corrections. A classification date alone records no successful release check. See the registry for the original retrieval date.</p>
      {missing.length > 0 && <details>
        <summary>{missing.length} registered sources have no check record</summary>
        <ul>{missing.map((source) => <li key={source.id}><a className="link" href={`#${source.id}`}>{source.title}</a></li>)}</ul>
      </details>}
      {(refresh?.status === 'error' || refresh?.status === 'partial') && <div role="status">
        <p>{refresh.status === 'partial'
          ? `The update on ${formatDate(refresh.finishedAt)} was incomplete. See the checks and retained data below.`
          : `The update attempted on ${formatDate(refresh.finishedAt)} failed. The previous validated snapshot is retained.`}</p>
        <ul>{refresh.errors.map((error, i) => <li key={error.step + i}>
          {error.step}{error.error && ' · ' + error.error}
          {error.sourceFailures?.map(failure => {
            const source = sourceById.get(failure.sourceId);
            const href = source && incidentLink(source, failure.url);
            return <div key={failure.sourceId}>
              {source && href ? <a className="link" href={href}>{source.publisher} ({source.id})</a>
                : failure.sourceId}{' · '}{failure.reason}
            </div>;
          })}
        </li>)}</ul>
      </div>}
      {refresh?.lastSuccessfulUpdateAt && <p>Last successful snapshot update: {formatDate(refresh.lastSuccessfulUpdateAt)}. {refresh.status === 'no_changes' ? 'No statistical changes were found.' : ''}</p>}
      {refresh?.freshnessCheckFailed && <p role="status">Some publishers could not be checked. The snapshot update does not establish that every source is current.</p>}
      <details open={issues.some((entry) => ['unknown', 'failed', 'newer_available'].includes(entry.status))}>
        <summary>{issues.length} release alerts or check failures · {manual} manual reviews · {entries.length} source records</summary>
        <ul className="source-checks__list">
          {[...entries].sort((a, b) => Number(['current', 'static'].includes(a.status)) - Number(['current', 'static'].includes(b.status))).map((entry) => (
            <li key={entry.sourceId}>
              <a href={`#${entry.sourceId}`} className="link">{entry.title || entry.sourceId}</a>
              <p><strong>{checkLabels[entry.status]}</strong> · {entry.status === 'manual_update_required' || (entry.status === 'static' && !entry.latestRelease) ? 'Classified' : 'Last checked'} {entry.checkedAt ? formatDate(entry.checkedAt) : 'not recorded'}{entry.lastSuccessfulCheckAt ? ` · Last successful check ${formatDate(entry.lastSuccessfulCheckAt)}` : ''}</p>
              <p>{entry.note}</p>
              {entry.comparisonUrl?.startsWith('https://www150.statcan.gc.ca/') && <a className="link" href={entry.comparisonUrl}>{entry.comparisonTitle}</a>}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
