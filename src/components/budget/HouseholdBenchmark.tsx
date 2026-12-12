import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Place } from '../../types/contract';
import { affordabilityFor, affordabilityInsightId, afterHousing, householdLabels, households, housingId, incomeId, typeId, type Household } from '../../data/affordability';
import { formatCAD, formatPercent, formatPeriod, geoQualifier } from '../../lib/format';
import { Select } from '../ui/Select';
import { SourceNote } from '../ui/SourceNote';
import { OWNER_LINES, type RentInfo, type Scenario } from './scenario';
import { CalcBadge } from './Provenance';

export function HouseholdBenchmark({ place, scenario, rent }: { place: Place; scenario: Scenario; rent: RentInfo }) {
  const [group, setGroup] = useState<Household>('household');
  const row = affordabilityFor(place);
  if (!row) return null;
  const { buying, user } = scenario;
  const [before, after] = row[group];
  const ownership = OWNER_LINES.every(line => user[line.id] != null) ? OWNER_LINES.reduce((sum, line) => sum + user[line.id], 0) : null;
  const cost = buying ? ownership : rent.value;
  const listing = !buying && !rent.overridden && rent.sourced;
  const balance = afterHousing(after, cost);
  return (
    <section className="bench" aria-labelledby="hh-bench-h">
      <div className="bench__head">
        <h3 id="hh-bench-h" className="h3">Household income and housing</h3>
        <CalcBadge />
      </div>
      <p className="bench__lead">
        {row.csd.name} municipality · 2021 Census. Try a historical income against the housing amount above.
        This example leaves your budget unchanged.
      </p>
      <Select label="2020 household income group" value={group} onChange={v => setGroup(v as Household)}
        options={households.map(value => ({ value, label: householdLabels[value] }))} />
      <div className="bench__result" aria-live="polite">
        <dl className="bench__dl">
          <div><dt className="label">2020 median before tax</dt><dd className="bench__num num">{formatCAD(before)}</dd></div>
          <div><dt className="label">2020 median after tax</dt><dd className="bench__num num">{formatCAD(after)}</dd></div>
        </dl>
        {after == null ? <p>The median after-tax income was withheld for this household type.</p>
          : cost == null ? <p>Enter {buying ? 'all four monthly ownership costs' : 'monthly rent'} above to see the calculation.</p>
          : <p className="bench__lead">
            {listing ? <>{formatPeriod(listing.period)} average asking rent · {rent.unit} · {geoQualifier(listing) || listing.geo.name + ' ' + listing.geo.level.toUpperCase()}</>
              : buying ? 'Your monthly ownership inputs' : 'Your monthly rent input'} · {formatCAD(cost)}.
            {' '}2020 median after-tax income ÷ 12 less this cost leaves <strong>{formatCAD(balance)} per month</strong> before other expenses.
          </p>}
      </div>
      <p className="bench__note">
        The income covers all tenures. Family types exclude additional people. This illustration mixes periods without adjusting for inflation.
        It cannot measure current affordability. Asking rents may cover a wider area and exclude utilities.
        {row.shortNonResponse >= 20 && <> High short-form non-response ({formatPercent(row.shortNonResponse)}). Use caution.</>}
      </p>
      <p className="bench__note">
        In the official 2021 Census, <strong>{formatPercent(buying ? row.ownerPercent : row.renterPercent)}</strong> of eligible {buying ? 'owners' : 'renters'} spent
        at least 30% of positive 2020 before-tax income on 2021 shelter, across household types outside farms and reserves.
        {row.nonResponsePercent >= 20 && <> High long-form non-response ({formatPercent(row.nonResponsePercent)}). Use caution.</>}{' '}
        <Link className="link" to={'/insights/' + affordabilityInsightId}>Explore the historical comparison</Link>
      </p>
      <SourceNote sourceId={[incomeId, typeId, housingId, ...(listing ? [listing.sourceId] : [])]} />
    </section>
  );
}
