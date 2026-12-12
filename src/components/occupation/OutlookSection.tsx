import { Link } from 'react-router-dom';
import type { Occupation, Place } from '../../types/contract';
import type { Loadable } from '../../data/useJSON';
import type { OutlookTable } from '../../types/outlooks';
import { englishGeoName, formatDate, formatPeriod } from '../../lib/format';
import { lookupOutlook, noOutlookReason, OUTLOOK_COLORS, type OutlookCell } from '../../lib/outlook';
import { Badge } from '../ui/Badge';
import { ButtonLink } from '../ui/Button';
import { MissingValue } from '../ui/EmptyState';
import { SourceNote } from '../ui/SourceNote';
import { OutlookScale } from './OutlookScale';

export interface OutlookSectionProps {
  occupation: Occupation;
  place: Place | null;
  places: Place[];
  outlooks: Loadable<OutlookTable>;
  /** Link that selects another place on this page. */
  placeHref: (placeId: string) => string;
}

const DATASET_ID = 'b0e112e9-cf53-4e79-8838-23cd98debe5b';

export function OutlookSection({ occupation, place, places, outlooks, placeHref }: OutlookSectionProps) {
  const table = outlooks.data;
  if (outlooks.error) return <MissingValue label="Outlooks could not be loaded" reason={outlooks.error.message} />;
  if (!table) return <p className="app-status" role="status">Loading outlooks…</p>;

  const chosen = place ? lookupOutlook(table, occupation.noc, place) : null;
  const er = place?.geo.economicRegions[0];
  const erName = er ? englishGeoName(er.name) : 'local';
  const groups = new Map<string, { cell: OutlookCell; members: Place[] }>();
  const unrated: Place[] = [];
  for (const member of [...places].sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const cell = lookupOutlook(table, occupation.noc, member);
    if (!cell) {
      unrated.push(member);
      continue;
    }
    const group = groups.get(cell.key);
    if (group) group.members.push(member);
    else groups.set(cell.key, { cell, members: [member] });
  }
  const areas = [...groups.values()].sort((a, b) => a.cell.geo.name.localeCompare(b.cell.geo.name, 'en'));
  const sections = [
    { title: 'Economic regions', rows: areas.filter(({ cell }) => !cell.fallback) },
    { title: 'Province-wide ratings only', rows: areas.filter(({ cell }) => cell.fallback) },
  ];
  const period = formatPeriod(table.edition, 'period');

  return (
    <div className="occ-outlook">
      <div className="ppanel occ-outlook__place">
        <p className="ppanel__title">{chosen ? `${englishGeoName(chosen.geo.name)} · ${chosen.fallback ? 'Province-wide' : 'Economic region'}` : place?.name ?? 'Choose a place'}</p>
        {!place && <p className="ppanel__text">Pick a place above to see ESDC’s rating for {occupation.title.toLowerCase()} in its economic region. Every place is listed further down.</p>}
        {place && chosen && (
          <>
            <p className="occ-outlook__rating">
              <span className="occ-outlook__swatch" style={{ background: OUTLOOK_COLORS[chosen.rating] }} aria-hidden="true" />
              <span className="occ-outlook__word">{chosen.label}</span>
              <span className="occ-outlook__period mono">{period}</span>
            </p>
            <OutlookScale rating={chosen.rating} />
            <p className="ppanel__note">
              {chosen.fallback === 'province' ? (
                <>
                  <Badge variant="neutral">Province-wide</Badge> This snapshot has no verified rating for the {erName} economic region. The rating for {englishGeoName(chosen.geo.name)} as a whole may differ from local conditions.
                </>
              ) : (
                <>
                  <Badge variant="neutral">Economic region</Badge> Rating for the {englishGeoName(chosen.geo.name)} economic region, the area ESDC rates; {place.name} sits inside it.
                </>
              )}
            </p>
          </>
        )}
        {place && !chosen && (
          <MissingValue
            label="No rating"
            reason={noOutlookReason(place)}
          />
        )}
      </div>
      <div className="ppanel occ-outlook__meaning">
        <p className="ppanel__title">What this means</p>
        <div className="ppanel__text">
          <p>
            ESDC rates employment prospects for each occupation and region over three years ({period}), using indicators such as expected employment growth, retirements and the number of
            unemployed workers with recent experience. It is ESDC’s assessment, not a forecast of jobs for you: a good rating does not guarantee work and a limited one does not rule it out. ESDC publishes the narrative behind each rating on Job Bank and in its{' '}
            <a className="link" href={`https://open.canada.ca/data/en/dataset/${DATASET_ID}`} target="_blank" rel="noreferrer noopener">open dataset</a>; read it before deciding.
          </p>
        </div>
        <ButtonLink to={`/?metric=noc_outlook&noc=${occupation.noc}${place ? `&place=${encodeURIComponent(place.id)}` : ''}`} size="sm" variant="outline" iconRight="arrowRight">
          See every place on the map
        </ButtonLink>
      </div>

      <div className="ppanel occ-outlook__all">
        <p className="ppanel__note">ESDC rates areas, not individual towns. Select a place to see which rating applies.</p>
        {sections.map(({ title, rows }) => rows.length > 0 && (
          <section key={title}>
            <h3 className="ppanel__title">{title}</h3>
            <div className="occ-outlook__groups">
              {rows.map(({ cell, members }) => (
                <div key={cell.key}>
                  <p className="occ-outlook__group-h">
                    {englishGeoName(cell.geo.name)} ·{' '}
                    <span className="occ-outlook__swatch occ-outlook__swatch--sm" style={{ background: OUTLOOK_COLORS[cell.rating] }} aria-hidden="true" />
                    {cell.label}
                  </p>
                  <PlaceChips rows={members} current={place?.id} href={placeHref} />
                </div>
              ))}
            </div>
          </section>
        ))}
        {unrated.length > 0 && (
          <section>
            <h3 className="ppanel__title">No verified rating in this snapshot ({unrated.length})</h3>
            <PlaceChips rows={unrated} current={place?.id} href={placeHref} />
          </section>
        )}
        <p className="ppanel__note">
          Ratings are for {period}
          {table.released ? `; released ${table.releasedFrom && table.releasedFrom !== table.released ? `${formatDate(table.releasedFrom)} to ` : ''}${formatDate(table.released)}` : ''}.
        </p>
      </div>
      <SourceNote className="occ-outlook__source" sourceId={table.sourceId} period={table.edition} periodType="period" />
    </div>
  );
}

function PlaceChips({ rows, current, href }: { rows: Place[]; current?: string; href: (id: string) => string }) {
  return (
    <ul className="occ-chips">
      {rows.map((p) => (
        <li key={p.id}>
          <Link className="occ-chip" to={href(p.id)} aria-current={current === p.id ? 'true' : undefined}>
            {p.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
