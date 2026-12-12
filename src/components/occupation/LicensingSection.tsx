import type { Occupation, Place, ProvinceCode } from '../../types/contract';
import type { Loadable } from '../../data/useJSON';
import type { RegulationOccupation, RegulationRecord, RegulationTable } from '../../types/regulation';
import { formatDate } from '../../lib/format';
import { PROVINCES } from '../../lib/places';
import { isReviewDue, requirementLabel, requirementMeaning, STATUS_LABEL, UNKNOWN_TEXT } from '../../lib/regulation';
import { MissingValue } from '../ui/EmptyState';
import { SourceNote } from '../ui/SourceNote';

/** Government of Canada guidance on regulated occupations and credential recognition for newcomers (page read 2026-12-10). */
export const FCR_URL = 'https://www.canada.ca/en/employment-social-development/programs/foreign-credential-recognition.html';

export interface LicensingSectionProps {
  occupation: Occupation;
  place: Place | null;
  regulation: Loadable<RegulationTable>;
}

function Chip({ status }: { status: RegulationRecord['status'] }) {
  return <span className={`lic-chip lic-chip--${status}`}>{STATUS_LABEL[status]}</span>;
}

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <a className="link" href={href} target="_blank" rel="noreferrer noopener">{children}</a>;
}

function RecordDetail({ table, record, headingLevel }: { table: RegulationTable; record: RegulationRecord; headingLevel?: boolean }) {
  const label = requirementLabel(table, record);
  const route = record.tradeRoute;
  const meaning = route?.rule ?? requirementMeaning(table, record);
  const due = isReviewDue(record.lastChecked);
  return (
    <div className="lic-detail">
      <p className="lic-detail__head">
        <Chip status={record.status} />
        {label && <span className="lic-detail__req" title={meaning ?? undefined}>{label}</span>}
        {headingLevel && <span className="lic-detail__where">{PROVINCES[record.jurisdiction].name}</span>}
      </p>
      {record.status === 'unknown' && <p className="lic-detail__unknown">{UNKNOWN_TEXT}</p>}
      {meaning && record.status !== 'unknown' && <p className="lic-detail__meaning">{meaning}</p>}
      <dl className="lic-detail__facts">
        {record.regulator && (
          <>
            <dt className="label">{record.status === 'unknown' ? 'Regulator to ask' : 'Regulator'}</dt>
            <dd>
              <ExternalLink href={record.regulator.url}>{record.regulator.name}</ExternalLink>
              {record.regulator.notReadable && <span className="lic-detail__aside"> · official site (could not be read automatically)</span>}
            </dd>
          </>
        )}
        {record.protectedTitles && record.protectedTitles.length > 0 && (
          <>
            <dt className="label">Protected titles</dt>
            <dd>{record.protectedTitles.join(' · ')}</dd>
          </>
        )}
        {record.internationalRoute && (
          <>
            <dt className="label">If you trained outside Canada</dt>
            <dd>
              {record.internationalRoute.summary}{' '}
              <ExternalLink href={record.internationalRoute.url}>Official page</ExternalLink>
            </dd>
          </>
        )}
        {route && (
          <>
            <dt className="label">Trade Qualifier route for foreign experience</dt>
            <dd>{route.recognition}</dd>
            <dt className="label">Exams</dt>
            <dd>{route.exams}</dd>
            <dt className="label">Application and exam fees</dt>
            <dd>{route.fees}</dd>
            <dt className="label">Application review and deadlines</dt>
            <dd>{route.timing}</dd>
            <dt className="label">Official guidance</dt>
            {route.sources.map((source) => (
              <dd key={source.id}>
                <ExternalLink href={source.url}>{source.title}</ExternalLink>
                {' · '}Read {formatDate(source.lastChecked)}
                {isReviewDue(source.lastChecked) && <strong> · Review due</strong>}
              </dd>
            ))}
          </>
        )}
        {record.notes && (
          <>
            <dt className="label">Notes</dt>
            <dd>{record.notes}</dd>
          </>
        )}
      </dl>
      <p className="lic-detail__checked mono">
        {record.sourceRead ? `Page read ${formatDate(record.lastChecked)}` : `Checked ${formatDate(record.lastChecked)}: the official page refused automated access, so it was not read`}
        {due && <span className="lic-detail__due"> · Review due: checked more than 180 days ago</span>}
        {' · '}
        <a className="link" href={record.sourceUrl} target="_blank" rel="noreferrer noopener">{record.sourceRead ? 'Official page' : 'Official page (not readable automatically)'}</a>
      </p>
    </div>
  );
}

function Group({ table, entry, place }: { table: RegulationTable; entry: RegulationOccupation; place: Place | null }) {
  const records = table.records.filter((r) => r.noc === entry.noc && (r.variant ?? '') === (entry.variant ?? ''));
  const byJur = new Map(records.map((r) => [r.jurisdiction, r]));
  const chosen = place ? byJur.get(place.province) : undefined;
  const sourceIds = [...new Set(records.filter((r) => r.sourceRead).flatMap((r) => [
    r.sourceId, ...(r.tradeRoute?.sources.map((s) => s.id) ?? []),
  ]))];
  const unread = [...new Set(records.filter((r) => !r.sourceRead).map((r) => r.jurisdiction))].map((c) => PROVINCES[c].name);
  return (
    <div className="lic-group">
      {entry.variant && <h3 className="lic-group__title">{entry.variantLabel ?? entry.group}</h3>}
      {entry.note && <p className="lic-group__note">{entry.note}</p>}
      <div className="ppanel lic-place">
        <p className="ppanel__title">{place ? `In ${PROVINCES[place.province].name}` : 'Choose a place'}</p>
        {!place && <p className="ppanel__text">Pick a place above to see the rule for its province or territory. Every province and territory is listed below.</p>}
        {place && chosen && <RecordDetail table={table} record={chosen} />}
        {place && !chosen && (
          <MissingValue label="Not researched yet" reason={`We have not yet looked up this rule for ${PROVINCES[place.province].name}. Check with the regulator or the Government of Canada guidance below.`} />
        )}
      </div>
      <div className="ppanel lic-all">
        <p className="ppanel__title">Every province and territory</p>
        <ul className="lic-grid">
          {table.jurisdictions.map((code: ProvinceCode) => {
            const r = byJur.get(code);
            const label = r ? requirementLabel(table, r) : null;
            return (
              <li key={code} className={['lic-cell', place?.province === code && 'is-current'].filter(Boolean).join(' ')}>
                <details>
                  <summary>
                    <span className="lic-cell__name">{PROVINCES[code].name}</span>
                    {r ? <Chip status={r.status} /> : <span className="lic-chip lic-chip--none">Not researched</span>}
                    {label && r?.status !== 'unknown' && <span className="lic-cell__req">{label}</span>}
                  </summary>
                  {r ? <RecordDetail table={table} record={r} /> : <p className="lic-detail__unknown">We have not yet looked up this rule. Check with the regulator.</p>}
                </details>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="lic-group__source">
        <SourceNote lead="Sources" sourceId={sourceIds} />
        {unread.length > 0 && <p className="lic-group__unread">Official pages that refused automated access and were not read: {unread.join(', ')}.</p>}
      </div>
    </div>
  );
}

/**
 * Licensing and regulation by province or territory. Statuses are read from official pages by hand and shown with the date;
 * 'unknown' is stated plainly and never rendered as 'not regulated'.
 */
export function LicensingSection({ occupation, place, regulation }: LicensingSectionProps) {
  if (regulation.error) return <MissingValue label="Licensing information could not be loaded" reason={regulation.error.message} />;
  const table = regulation.data;
  if (!table) return <p className="app-status" role="status">Loading licensing information…</p>;
  const entries = table.occupations.filter((o) => o.noc === occupation.noc);
  return (
    <div className="lic">
      {entries.length === 0 ? (
        <div className="ppanel ppanel--quiet">
          <p className="ppanel__text">
            We have not yet checked licensing or registration rules for this occupation (“{occupation.title}”). That does not mean it is unregulated: many occupations are,
            and the rules differ by province and territory.
          </p>
        </div>
      ) : (
        entries.map((entry) => <Group key={entry.variant ?? 'main'} table={table} entry={entry} place={place} />)
      )}
      <div className="ppanel ppanel--quiet lic-fcr">
        <p className="ppanel__title">Is this occupation regulated where you will work?</p>
        <p className="ppanel__text">
          The Government of Canada explains how foreign credential recognition works for regulated jobs and skilled trades, and links to a tool for checking your job:{' '}
          <ExternalLink href={FCR_URL}>Foreign Credential Recognition (Employment and Social Development Canada)</ExternalLink>. Rules are set by each province and territory and
          applied by its regulator; confirm with the regulator before you plan around anything shown here.
        </p>
      </div>
    </div>
  );
}
