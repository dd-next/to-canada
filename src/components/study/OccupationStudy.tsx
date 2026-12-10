import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCore } from '../../data/core';
import { useJSON } from '../../data/useJSON';
import { formatNumber, formatPercent } from '../../lib/format';
import type { Occupation } from '../../types/contract';
import type { CensusFieldSeries, CredentialFields, ListedField, OccupationFields } from '../../types/study';
import { EmptyState } from '../ui/EmptyState';
import '../../styles/study.css';

const credentials = [
  ['college', 'College, CEGEP or other non-university credential'],
  ['bachelors', 'Bachelor’s degree or higher'],
] as const;

function SeriesResult({ series, fields, noc }: { series: CensusFieldSeries; fields: ListedField[] | undefined; noc: string }) {
  const [open, setOpen] = useState(false);
  const codes = useMemo(() => {
    const result = new Map<string, { title: string; categories: Set<string> }>();
    for (const field of fields ?? []) {
      const digits = field.cip.replace('.', '');
      if (!field.series || !series.cipPrefixes.some(prefix => digits.startsWith(prefix.replace('.', '')))) continue;
      const entry = result.get(field.cip) ?? { title: field.title, categories: new Set<string>() };
      entry.categories.add(field.category);
      result.set(field.cip, entry);
    }
    return [...result].sort(([a], [b]) => a.localeCompare(b));
  }, [series, fields]);
  return <li className="study-series">
    <strong>{series.title}</strong> · {formatPercent(series.share)} ({formatNumber(series.count)} people)
    <p className="study-version">{series.ciLow != null && series.ciHigh != null
      ? <>95% confidence interval for the count · {formatNumber(series.ciLow)}–{formatNumber(series.ciHigh)} people.</>
      : 'A full confidence interval for this count is unavailable.'}</p>
    {codes.length ? <details onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>{formatNumber(codes.length)} {codes.length === 1 ? 'code' : 'codes'} in the IRCC field list</summary>
      {open && <ul>{codes.map(([code, entry]) => <li key={code}>
        <Link to={'/study/fields?' + new URLSearchParams({ q: code, noc }).toString() + '#fields-table'}>{code} · {entry.title}</Link>
        {' · '}{[...entry.categories].join(' / ')}
      </li>)}</ul>}
    </details> : fields && <p className="study-version">No current IRCC code has a verified match to this Census group.</p>}
  </li>;
}

function CredentialSeries({ label, slice, fields, noc, compact }: {
  label: string; slice: CredentialFields; fields: ListedField[] | undefined; noc: string; compact: boolean;
}) {
  if (compact) {
    const first = slice.series[0];
    return <section><h4>{label}</h4>{first ? <p>{first.title} · {formatPercent(first.share)} of this credential group</p>
      : <p>No series meets the publication thresholds.</p>}</section>;
  }
  return <section className="study-credential">
    <h4 className="h3">{label}</h4>
    <p className="study-version">{slice.total === null ? 'The all-fields count is unavailable.' : <>All fields combined · {formatNumber(slice.total)} people.</>}</p>
    {slice.series.length ? <>
      <ul className="study-series-list">{slice.series.slice(0, 4).map(s => <SeriesResult key={s.code} series={s} fields={fields} noc={noc} />)}</ul>
      {slice.series.length > 4 && <details className="study-more"><summary>Show {slice.series.length - 4} more series</summary>
        <ul className="study-series-list">{slice.series.slice(4).map(s => <SeriesResult key={s.code} series={s} fields={fields} noc={noc} />)}</ul>
      </details>}
    </> : <p>No series meets the publication thresholds.</p>}
  </section>;
}

export function OccupationStudy({ occupation, fields, compact = false }: { occupation: Occupation; fields?: ListedField[]; compact?: boolean }) {
  const section = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(!compact);
  useEffect(() => {
    if (!compact || visible || !section.current) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '300px' });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [compact, visible]);
  const feed = useJSON<OccupationFields>(visible || !compact ? 'study/occupation-fields.json' : null);
  const { sourceById } = useCore();
  const entry = feed.data?.byNoc[occupation.noc];
  const combined = feed.data?.coverage.excludedOccupationAggregates.find(a => a.includes.includes(occupation.noc));
  const source = feed.data && sourceById.get(feed.data.sourceId);
  return <div className="study-occ" ref={section}>
    <h3 className="h3">What people working as {occupation.title} studied (2021 Census)</h3>
    <p>Canada, ages 25–64. The Census recorded the field of the highest completed credential for people who worked between January 2020 and May 2021. A field can lead to many occupations. This association establishes neither a job requirement nor eligibility for a PGWP.</p>
    {feed.loading && <p role="status">Loading Census fields…</p>}
    {feed.error && <EmptyState title="Census fields could not be loaded">Reload the page to try again.</EmptyState>}
    {feed.data && !entry && <EmptyState title="No published field series for this occupation">
      {combined && <>Statistics Canada reports NOCs {combined.includes.join(', ')} together in Census group {combined.code}. An individual occupation breakdown is unavailable.</>}
    </EmptyState>}
    {entry && <>
      {!compact && !fields && <p role="status">The IRCC field list is unavailable. Census estimates are shown below.</p>}
      <p className="study-version">Series shown have at least 25 people and 1% of this occupation’s credential group. Each share uses the all-fields count for that group. Census counts are rounded and the 95% confidence limits describe the counts.</p>
      <div className="study-credentials">{credentials.map(([key, label]) => <CredentialSeries key={key} label={label}
        slice={entry[key]} fields={fields} noc={occupation.noc} compact={compact} />)}</div>
    </>}
    <p className="study-actions">{compact && <Link to={'/study/fields?noc=' + occupation.noc}>Explore fields for NOC {occupation.noc}</Link>}
      {source && <a href={source.url}>Statistics Canada · 2021 Census, table 98-10-0447-01</a>}</p>
  </div>;
}
