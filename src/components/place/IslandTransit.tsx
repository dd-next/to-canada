import samples from '../../data/island-transit.json';
import { ProfileSection } from './ProfileSection';

const dayFormat = new Intl.DateTimeFormat('en-CA', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });

function minutes(time: string) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

function ServiceDay({ date, times }: { date: string; times: string[] }) {
  const day = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6))));
  const gaps = times.slice(1).map((time, i) => minutes(time) - minutes(times[i]));
  return (
    <div>
      <h4>{dayFormat.format(day)}</h4>
      {times.length ? (
        <>
          <p>{times.length} departures · {times[0]}–{times.at(-1)}</p>
          <p>{times.filter(time => time >= '18:00').length} from 18:00</p>
          {gaps.length > 0 && <p>Longest gap {Math.max(...gaps)} min</p>}
          <details>
            <summary>Departure times</summary>
            <p className="mono">{times.join(' · ')}</p>
          </details>
        </>
      ) : <p>No direct trips scheduled between these stops.</p>}
    </div>
  );
}

export function IslandTransit({ placeId }: { placeId: string }) {
  if (!Object.hasOwn(samples, placeId)) return null;
  const sample = samples[placeId as keyof typeof samples];
  const ferry = placeId === 'nanaimo' ? 'Departure Bay to Horseshoe Bay'
    : placeId === 'courtenay' ? 'Little River to Powell River' : null;
  return (
    <ProfileSection id="car-free" className="place__body" num="01" title="Getting around without a car"
      dek="One direct bus journey in December 2026. Check your own address, return trip and shift times separately.">
      <div className="ppanel">
        <h3 className="ppanel__title">{sample.origin} → {sample.destination}</h3>
        <p>BC Transit {sample.routes.length === 1 ? 'route' : 'routes'} {sample.routes.join(', ')} · Local time</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 16rem), 1fr))', gap: 'var(--s-4)' }}>
          {Object.entries(sample.departures).map(([date, times]) => <ServiceDay key={date} date={date} times={times} />)}
        </div>
        <p className="ppanel__text">
          {ferry ? <>BC Ferries connects {ferry}. Check sailing times and foot passenger deadlines before choosing a bus.</>
            : <>We haven’t verified a bus connection to a ferry terminal from this stop.</>}
        </p>
        <p className="ppanel__note">
          <a href="https://www.bctransit.com/open-data/">BC Transit schedule data (GTFS)</a>
          {ferry && <> and <a href="https://www.bctransit.com/plan-a-trip/connecting-bcferries-translink/">ferry connections</a></>}
          {' '}checked December 12, 2026. Gaps measure time between consecutive scheduled departures.
          This sample excludes transfers, walking time, delays and cancellations. Citywide access to jobs within 30 or 60 minutes remains unknown.
        </p>
      </div>
    </ProfileSection>
  );
}
