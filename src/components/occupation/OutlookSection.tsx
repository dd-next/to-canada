import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { Occupation, Place } from '../../types/contract';
import type { Loadable } from '../../data/useJSON';
import type { OutlookTable } from '../../types/outlooks';
import { englishGeoName, formatDate, formatPeriod } from '../../lib/format';
import { LOW_EMPLOYMENT_NOTE, lookupOutlook, noOutlookReason, OUTLOOK_COLORS, OUTLOOK_LABELS } from '../../lib/outlook';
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
  const rows = useMemo(() => (table ? places.map((p) => ({ place: p, cell: lookupOutlook(table, occupation.noc, p) })) : []), [table, places, occupation.noc]);
  if (outlooks.error) return <MissingValue label="Outlooks could not be loaded" reason={outlooks.error.message} />;
  if (!table) return <p className="app-status" role="status">Loading outlooks…</p>;

  const chosen = place ? lookupOutlook(table, occupation.noc, place) : null;
  const er = place?.geo.economicRegions[0];
  const erName = er ? englishGeoName(er.name) : 'local';
  const counts = OUTLOOK_LABELS.map((_, i) => rows.filter((r) => r.cell?.rating === i && !r.cell.fallback).length);
  const byRating = (i: number) => rows.filter((r) => r.cell?.rating === i && !r.cell.fallback).sort((a, b) => a.place.name.localeCompare(b.place.name));
  const provinceOnly = rows.filter((r) => r.cell?.fallback).sort((a, b) => a.place.name.localeCompare(b.place.name));
  const unrated = rows.filter((r) => !r.cell).sort((a, b) => a.place.name.localeCompare(b.place.name));
  const anyRated = rows.some((r) => r.cell);
  const period = formatPeriod(table.edition, 'period');

  return (
    <div className="occ-outlook">
      <div className="ppanel occ-outlook__place">
        <p className="ppanel__title">{place ? `In ${place.name}` : 'Choose a place'}</p>
        {!place && <p className="ppanel__text">Pick a place above to see ESDC’s rating for {occupation.title.toLowerCase()} in its economic region. Every place is listed further down.</p>}
        {place && chosen && (
          <>
            <p className="occ-outlook__rating">
              <span className="occ-outlook__swatch" style={{ background: OUTLOOK_COLORS[chosen.rating] }} aria-hidden="true" />
              <span className="occ-outlook__word">{chosen.label}</span>
              <span className="occ-outlook__period mono">{period}</span>
            </p>
            <OutlookScale rating={chosen.rating} markLabel={place.name} />
            <p className="ppanel__note">
              {chosen.fallback === 'province' ? (
                <>
                  <Badge variant="neutral">Province-wide</Badge> ESDC gives no rating for the {erName} economic region, so this is the rating for {englishGeoName(chosen.geo.name)} as a whole. It may not reflect {erName}: {LOW_EMPLOYMENT_NOTE}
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
        <div className="ppanel__text occ-outlook__meaning">
          <p>
            <strong>What this means.</strong> ESDC rates employment prospects for each occupation and region over three years ({period}), using indicators such as expected employment growth, retirements and the number of
            unemployed workers with recent experience. It is ESDC’s assessment, not a forecast of jobs for you: a good rating does not guarantee work and a limited one does not rule it out. ESDC publishes the narrative behind each rating on Job Bank and in its{' '}
            <a className="link" href={`https://open.canada.ca/data/en/dataset/${DATASET_ID}`} target="_blank" rel="noreferrer noopener">open dataset</a>; read it before deciding.
          </p>
        </div>
        <ButtonLink to={`/?metric=noc_outlook&noc=${occupation.noc}${place ? `&place=${encodeURIComponent(place.id)}` : ''}`} size="sm" variant="outline" iconRight="arrowRight">
          See every place on the map
        </ButtonLink>
      </div>

      <div className="ppanel occ-outlook__all">
        <p className="ppanel__title">Across our places</p>
        {anyRated ? (
          <>
            <OutlookScale rating={null} counts={counts} />
            <div className="occ-outlook__groups">
              {[4, 3, 2, 1, 0].map((i) => {
                const list = byRating(i);
                return (
                  <div key={i} className="occ-outlook__group">
                    <p className="occ-outlook__group-h">
                      <span className="occ-outlook__swatch occ-outlook__swatch--sm" style={{ background: OUTLOOK_COLORS[i] }} aria-hidden="true" />
                      {OUTLOOK_LABELS[i]} <span className="num">({list.length})</span>
                    </p>
                    {list.length > 0 && <PlaceChips rows={list.map((r) => r.place)} current={place?.id} href={placeHref} />}
                  </div>
                );
              })}
              {provinceOnly.length > 0 && (
                <div className="occ-outlook__group">
                  <p className="occ-outlook__group-h">Province-wide rating only ({provinceOnly.length})</p>
                  <PlaceChips rows={provinceOnly.map((r) => r.place)} current={place?.id} href={placeHref} suffix={(p) => provinceOnly.find((r) => r.place.id === p.id)?.cell?.label ?? ''} />
                </div>
              )}
              {unrated.length > 0 && (
                <div className="occ-outlook__group">
                  <p className="occ-outlook__group-h">
                    <span className="occ-outlook__swatch occ-outlook__swatch--sm is-missing" aria-hidden="true" />
                    Not rated by ESDC ({unrated.length})
                  </p>
                  <PlaceChips rows={unrated.map((r) => r.place)} current={place?.id} href={placeHref} />
                </div>
              )}
            </div>
          </>
        ) : (
          <MissingValue label="No ratings for this occupation" reason="ESDC rated this occupation “Undetermined” in every economic region our places sit in." />
        )}
        <p className="ppanel__note">
          Each place takes the rating of its main economic region, so neighbouring places can share one. Ratings are for {period}
          {table.released ? `; released ${table.releasedFrom && table.releasedFrom !== table.released ? `${formatDate(table.releasedFrom)} to ` : ''}${formatDate(table.released)}` : ''}.
        </p>
      </div>
      <SourceNote className="occ-outlook__source" sourceId={table.sourceId} period={table.edition} periodType="period" />
    </div>
  );
}

function PlaceChips({ rows, current, href, suffix }: { rows: Place[]; current?: string; href: (id: string) => string; suffix?: (p: Place) => string }) {
  return (
    <ul className="occ-chips">
      {rows.map((p) => (
        <li key={p.id}>
          <Link className="occ-chip" to={href(p.id)} aria-current={current === p.id ? 'true' : undefined}>
            {p.name}
            {suffix && <span className="occ-chip__sub"> · {suffix(p)}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
