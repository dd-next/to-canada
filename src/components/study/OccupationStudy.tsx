import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCore } from '../../data/core';
import { useJSON, type Loadable } from '../../data/useJSON';
import { formatNumber, formatPercent, missingReason } from '../../lib/format';
import { FieldLinks } from './DetailedFields';
import type { Occupation, Place } from '../../types/contract';
import type { CensusFieldSeries, CredentialFields, FieldDirectory, ListedField, OccupationFields } from '../../types/study';
import { EmptyState } from '../ui/EmptyState';
import '../../styles/study.css';

const credentials = [
  ['college', 'College, CEGEP or other non-university credential'],
  ['bachelors', 'Bachelor’s degree or higher'],
] as const;

function SeriesResult({ series, fields, noc, place }: { place?: Place | null; series: CensusFieldSeries; fields: ListedField[] | undefined; noc: string }) {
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
    <strong>{series.title}</strong> · {formatNumber(series.count)} people ({formatPercent(series.share)}) studied this broad Census field.
    <p className="study-version">{series.ciLow != null && series.ciHigh != null
      ? <>95% confidence interval for the count · {formatNumber(series.ciLow)}–{formatNumber(series.ciHigh)} people.</>
      : 'A full confidence interval for this count is unavailable.'}</p>
    {codes.length ? <details onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>{formatNumber(codes.length)} six-digit IRCC {codes.length === 1 ? 'code' : 'codes'} in this field across credential levels</summary>
      {open && <><p>The Census estimates a total for this broad field. The specific programs these workers completed are unknown. IRCC lists these six-digit codes for the whole field across credential levels and occupations. Ask the school to confirm the credential and six-digit CIP code for your program.</p>
        <ul>{codes.map(([code, entry]) => <li key={code}>
        <Link to={'/study/fields?' + new URLSearchParams({ q: code, noc, ...(place ? { place: place.id } : {}) }).toString() + '#fields-table'}>{code} · {entry.title}</Link>
        {' · '}{[...entry.categories].join(' / ')}
      </li>)}</ul></>}
    </details> : fields && <p className="study-version">No current IRCC code has a verified match to this Census group.</p>}
  </li>;
}

function CredentialSeries({ label, slice, fields, noc, compact, place }: {
  place?: Place | null;
  label: string; slice: CredentialFields; fields: ListedField[] | undefined; noc: string; compact: boolean;
}) {
  const unavailable = Object.entries(slice.unavailableSeries ?? {});
  let coverage;
  if (slice.total === null) {
    coverage = <p>The all-fields count is unavailable. {missingReason(slice.flags)}. Shares cannot be calculated.</p>;
  } else if (slice.total === 0) {
    coverage = <p>The published all-fields count is zero after Census rounding. A share cannot be calculated.</p>;
  } else if (unavailable.length) {
    coverage = <p>Unavailable field counts. {unavailable.map(([code, flags]) =>
      <span key={code}>Census field {code} · {missingReason(flags)}. </span>)}Shares are shown only for fields with a published count that meets both thresholds.</p>;
  } else if (!slice.series.length) {
    coverage = <p>No series meets the publication thresholds.</p>;
  }
  const first = slice.series[0];
  if (compact) return <section><h4>{label}</h4>{first && <p>{first.title} · {formatPercent(first.share)} of this credential group</p>}{coverage}</section>;
  return <section className="study-credential">
    <h4 className="h3">{label}</h4>
    {slice.total !== null && slice.total > 0 && <p className="study-version">All fields combined · {formatNumber(slice.total)} people.</p>}
    {coverage}
    {slice.series.length > 0 && <>
      <ul className="study-series-list">{slice.series.slice(0, 4).map(s => <SeriesResult key={s.code} series={s} fields={fields} noc={noc} place={place} />)}</ul>
      {slice.series.length > 4 && <details className="study-more"><summary>Show {slice.series.length - 4} more series</summary>
        <ul className="study-series-list">{slice.series.slice(4).map(s => <SeriesResult key={s.code} series={s} fields={fields} noc={noc} place={place} />)}</ul>
      </details>}
    </>}
  </section>;
}

export function OccupationStudy({ occupation, directory, compact = false, place }: {
  occupation: Occupation; place?: Place | null; directory?: Loadable<FieldDirectory>; compact?: boolean;
}) {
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
    <p>Statistics Canada estimated these counts from the 2021 Census long-form 25% sample of people in private households. The figures cover people in Canada aged 25–64 who worked between January 2020 and May 2021. The field describes their highest completed credential. A field can lead to many occupations. Check the job requirements and IRCC’s PGWP rules separately.</p>
    {feed.loading && <p role="status">Loading Census fields…</p>}
    {feed.error && <EmptyState title="Census fields could not be loaded">Reload the page to try again.</EmptyState>}
    {feed.data && !entry && <EmptyState title="No published field series for this occupation">
      {combined && <>Statistics Canada reports NOCs {combined.includes.join(', ')} together in Census group {combined.code}. An individual occupation breakdown is unavailable.</>}
    </EmptyState>}
    {entry && <>
      <FieldLinks noc={occupation.noc} place={place} fields={directory?.data?.rows} compact={compact} />
      {directory?.loading && <p role="status">Loading IRCC codes for these fields…</p>}
      {directory?.error && <p role="status">The IRCC field list is unavailable. Census estimates are shown below.</p>}
      <p className="study-version">Series shown have at least 25 people and 1% of this occupation’s credential group. Each share uses the all-fields count for that group. Census counts are rounded and the 95% confidence limits describe the counts.</p>
      <div className="study-credentials">{credentials.map(([key, label]) => <CredentialSeries key={key} label={label}
        slice={entry[key]} fields={directory?.data?.rows} noc={occupation.noc} compact={compact} place={place} />)}</div>
    </>}
    <p className="study-actions">{compact && <Link to={'/study/fields?noc=' + occupation.noc + (place ? '&place=' + place.id : '')}>Explore fields for NOC {occupation.noc}</Link>}
      {source && <a href={source.url}>Statistics Canada · 2021 Census, table 98-10-0447-01</a>}</p>
  </div>;
}
