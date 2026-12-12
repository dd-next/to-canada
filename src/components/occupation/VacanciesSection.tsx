import { useState } from 'react';
import type { ChartSpec, Flag, Occupation, Place, Unit, WageTable } from '../../types/contract';
import type { VacancyRegion, VacancyTable } from '../../types/vacancies';
import type { Loadable } from '../../data/useJSON';
import { ChartRenderer } from '../../charts';
import { englishGeoName, formatPeriod } from '../../lib/format';
import { lookupWage } from '../../lib/layers';
import { latestOf, lookupVacancy, missingFlag, partHeading, partWhere, qualityText, statusText, type ResolvedPart } from '../../lib/vacancies';
import { Badge } from '../ui/Badge';
import { ButtonLink } from '../ui/Button';
import { MissingValue } from '../ui/EmptyState';
import { SegmentedControl } from '../ui/SegmentedControl';
import { SourceNote } from '../ui/SourceNote';
import { Stat } from '../ui/Stat';
import { geoName, lineSpec, noWageReason } from '../place/data';

export interface VacanciesSectionProps {
  occupation: Occupation;
  place: Place | null;
  vacancies: Loadable<VacancyTable>;
  wages: Loadable<WageTable>;
}

type Measure = 'rate' | 'vacancies' | 'wage';
const MEASURES: Record<Measure, { label: string; unit: Unit; title: string; decimals: number }> = {
  rate: { label: 'Vacancy rate', unit: 'percent', title: 'Job vacancy rate', decimals: 1 },
  vacancies: { label: 'Job vacancies', unit: 'count', title: 'Job vacancies', decimals: 0 },
  wage: { label: 'Offered wage', unit: 'CAD_hour', title: 'Average offered hourly wage', decimals: 2 },
};

/**
 * Statistics Canada Job Vacancy and Wage Survey (JVWS): vacancies and the hourly wage employers offer for
 * vacant positions. The wage is advertised pay for open jobs; Job Bank's wage (Wages section) is what people
 * employed in the occupation earn. The two are shown side by side and never merged.
 */
export function VacanciesSection({ occupation, place, vacancies, wages }: VacanciesSectionProps) {
  const [measure, setMeasure] = useState<Measure>('rate');
  if (!place)
    return (
      <div className="ppanel ppanel--quiet">
        <p className="ppanel__text">Choose a place above to see job vacancies and advertised pay for {occupation.title.toLowerCase()} in its economic region.</p>
      </div>
    );
  if (vacancies.error) return <MissingValue label="Vacancy data could not be loaded" reason={vacancies.error.message} />;
  const table = vacancies.data;
  if (!table) return <p className="app-status" role="status">Loading vacancy data…</p>;
  const { vacancies: vac, wage, info, status } = lookupVacancy(table, occupation, place);
  if (!info)
    return (
      <MissingValue label="No vacancy data for this place" reason={`This snapshot has no separate vacancy estimate for the economic region that includes ${place.name}. Some survey areas combine several regions.`} />
    );
  const erName = geoName(info.regionGeo.name).split(',')[0];
  const regionWhere = info.wholeProvince ? englishGeoName(info.regionGeo.name).split(',')[0] : `the ${erName} economic region`;
  const rate = latestOf(info.region, 'rate');
  const count = latestOf(info.region, 'vacancies');
  const employees = latestOf(info.region, 'employees');
  const regionFlags = (q: string, v: number | null): Flag[] => ['regional_value', ...(v === null ? [missingFlag(q)] : q === 'E' ? (['use_with_caution'] as Flag[]) : [])];

  const jobBank = wages.data ? lookupWage(wages.data, occupation.noc, place) : null;
  const jbAnnual = jobBank?.annual ?? false;

  const series = (r: VacancyRegion, label: string, id: string) => ({
    id,
    label,
    points: table.periods.map((t, i) => ({
      x: t,
      y: r[measure][i],
      f: r[measure][i] === null ? [missingFlag(r[`${measure}Q` as 'rateQ'][i])] : r[`${measure}Q` as 'rateQ'][i] === 'E' ? (['use_with_caution'] as Flag[]) : undefined,
    })),
  });
  const m = MEASURES[measure];
  const provinceName = info.provinceGeo ? englishGeoName(info.provinceGeo.name) : null;
  const spec: ChartSpec = lineSpec({
    id: `jvws-${measure}-${info.regionKey}`,
    title: `${m.title}, all occupations, since ${formatPeriod(table.periods[0], 'quarter')}`,
    subtitle: `${erName}${info.wholeProvince ? '' : ' economic region'}${info.province && !info.wholeProvince && provinceName ? ` and ${provinceName}` : ''} · quarterly, not seasonally adjusted`,
    unit: m.unit,
    series: [series(info.region, `${erName}${info.wholeProvince ? '' : ' (economic region)'}`, `er-${measure}`), ...(info.province && !info.wholeProvince && provinceName ? [series(info.province, provinceName, `prov-${measure}`)] : [])],
    sourceIds: [table.sourceId],
    notes: 'Quarterly values are not seasonally adjusted, so compare a quarter with the same quarter a year earlier. Gaps are quarters Statistics Canada did not publish or rated too unreliable.',
  });

  return (
    <div className="occ-vac">
      <div className="ppanel occ-vac__occ">
        <p className="ppanel__title">{vac ? partHeading(vac) : occupation.title}</p>
        <OccupationVacancies occupation={occupation} vac={vac} where={info.wholeProvince ? regionWhere : 'this region or its province'} status={status.vacancies} period={table.occupationPeriod} />
        <p className="ppanel__note">
          Statistics Canada publishes vacancies by occupation but no vacancy rate: a rate needs the number of employees in the occupation, which this survey does not report by occupation. The rate beside this is for all occupations.
        </p>
        <SourceNote sourceId={table.occupationSourceId} period={table.occupationPeriod} periodType="quarter" />
      </div>

      <div className="ppanel occ-vac__region">
        <p className="ppanel__title">All occupations in {regionWhere}</p>
        <div className="pstats pstats--2">
          <Stat
            label="Job vacancy rate"
            value={rate.value}
            unit="percent"
            decimals={1}
            period={table.latest}
            periodType="quarter"
            qualifier={`Economic region: ${erName}`}
            flags={regionFlags(rate.quality, rate.value)}
            missingReason={rate.value === null ? 'Statistics Canada did not publish a rate for this region and quarter.' : null}
            note={qualityText(rate.quality) ?? undefined}
          />
          <Stat
            label="Job vacancies"
            value={count.value}
            unit="count"
            period={table.latest}
            periodType="quarter"
            qualifier={employees.value !== null ? `${Math.round(employees.value).toLocaleString('en-CA')} payroll employees` : null}
            flags={regionFlags(count.quality, count.value)}
            missingReason={count.value === null ? 'Statistics Canada did not publish a count for this region and quarter.' : null}
          />
        </div>
        <p className="ppanel__note">
          A job is vacant when an employer is actively recruiting for it from outside the organization. The rate is vacancies as a share of all positions (vacancies plus payroll employees). Economic regions can contain several cities, so {place.name}’s own figure may differ.
        </p>
        <ChartRenderer
          spec={spec}
          titleLevel={4}
          periodType="quarter"
          linkPlaces={false}
          height={230}
          showSource={false}
          controls={
            <SegmentedControl
              label="Vacancy measure"
              size="sm"
              value={measure}
              onChange={setMeasure}
              options={(Object.keys(MEASURES) as Measure[]).map((k) => ({ value: k, label: MEASURES[k].label }))}
            />
          }
        />
        <SourceNote sourceId={table.sourceId} period={table.latest} periodType="quarter" />
        <div className="occ-vac__links">
          <ButtonLink to={`/?metric=jvws_vacancy_rate&place=${encodeURIComponent(place.id)}`} size="sm" variant="outline" iconRight="arrowRight">
            Compare vacancy rates on the map
          </ButtonLink>
        </div>
      </div>

      <div className="ppanel occ-vac__pay">
        <p className="ppanel__title">Advertised pay and pay of employed workers</p>
        <div className="occ-vac__pair">
          <Stat
            size="lg"
            label={wage && !wage.exact ? `Average offered hourly wage · wider group ${wage.code}` : 'Average offered hourly wage'}
            value={wage?.value ?? null}
            unit="CAD_hour"
            decimals={2}
            period={wage ? table.occupationPeriod : null}
            periodType="quarter"
            qualifier={wage ? partWhere(wage) : null}
            flags={wage?.flags ?? ['not_available']}
            missingReason={wage ? null : `Statistics Canada publishes no average offered wage for this occupation, or any group containing it, in ${info.wholeProvince ? regionWhere : 'this region or its province'}.${statusText(status.wage) ? ` ${statusText(status.wage)}.` : ''}`}
          >
            {wage && <PartLevel part={wage} occupation={occupation} what="wage" />}
          </Stat>
          <Stat
            size="lg"
            label="Median wage of employed workers (Job Bank)"
            value={jobBank?.median ?? null}
            unit={jbAnnual ? 'CAD_year' : 'CAD_hour'}
            period={jobBank ? (jobBank.referencePeriod ?? 'Not recorded') : null}
            periodType="period"
            qualifier={jobBank ? (jobBank.fallback === 'province' ? `Province-wide value (${geoName(jobBank.geo.name)})` : `Economic region: ${erName}`) : null}
            flags={jobBank ? [jobBank.fallback === 'province' ? 'provincial_value' : 'regional_value'] : ['not_available']}
            missingReason={wages.error ? wages.error.message : jobBank ? null : wages.data ? noWageReason(place) : 'Loading wages…'}
          >
            {jobBank && <p className="occ-vac__level">Unit group {occupation.noc} · {occupation.title}</p>}
          </Stat>
        </div>
        <p className="ppanel__text occ-vac__why">
          <strong>How to read these figures.</strong> The survey averages the hourly rates employers offered in {formatPeriod(table.occupationPeriod, 'quarter')}, using the low end of any advertised range. Job Bank reports the median for people already working in this occupation.
          {jbAnnual && ' Job Bank reports annual pay here. Comparing it with an hourly offer requires hours and weeks worked.'}
          {' '}The groups, places and periods can differ. Neither figure predicts your starting pay.
        </p>
        <SourceNote sourceId={[table.occupationSourceId, ...(wages.data ? [wages.data.sourceId] : [])]} period={null} />
      </div>
    </div>
  );
}

function PartLevel({ part, occupation, what }: { part: ResolvedPart; occupation: Occupation; what: string }) {
  return (
    <div className="occ-vac__level">
      <p>
        <Badge variant="neutral">{part.exact ? 'This occupation' : 'Wider group'}</Badge> {what === 'wage' && partHeading(part)}
      </p>
      {!part.exact && (
        <p>
          Statistics Canada does not publish this {what} for {occupation.title.toLowerCase()} on its own here, so the {part.level} that contains it is shown. It also covers other occupations.
        </p>
      )}
      {part.scope === 'province' && <p>No economic-region value is published at this level, so this is for all of {geoName(part.geo.name)}.</p>}
      {part.quality !== 'E' && qualityText(part.quality) && <p>{qualityText(part.quality)}.</p>}
    </div>
  );
}

function OccupationVacancies({ occupation, vac, where, period, status }: { occupation: Occupation; vac: ResolvedPart | null; where: string; period: string; status: 'F' | 'x' | null }) {
  return (
    <Stat
      size="lg"
      label={vac && !vac.exact ? 'Job vacancies across the wider group' : 'Job vacancies'}
      value={vac?.value ?? null}
      unit="count"
      period={vac ? period : null}
      periodType="quarter"
      qualifier={vac ? partWhere(vac) : null}
      flags={vac?.flags ?? ['not_available']}
      missingReason={vac ? null : `Statistics Canada publishes no job vacancy count for ${occupation.title.toLowerCase()}, or any group containing it, in ${where}.${statusText(status) ? ` ${statusText(status)}.` : ''} Counts are withheld when the estimate is too unreliable or too few employers reported.`}
    >
      {vac && <PartLevel part={vac} occupation={occupation} what="count" />}
      {vac && vac.value === 0 && (
        <p className="occ-vac__level">Counts are rounded to the nearest 5; a published 0 means Statistics Canada’s estimate rounds to zero; an estimate of zero does not prove that no employer was hiring.</p>
      )}
    </Stat>
  );
}
