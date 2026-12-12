import type { ChartSpec, MetricDef, Observation, Place, Series } from '../../types/contract';
import type { CoreData } from '../../data/core';
import { formatNumber, formatPeriod, geoQualifier } from '../../lib/format';
import { ChartRenderer } from '../../charts';
import { ObservationList } from '../data/ObservationList';
import { MissingValue } from '../ui/EmptyState';
import { SourceNote } from '../ui/SourceNote';
import { climateMetric, climateSeries, findMetric, toChartSeries } from './data';

/** One source line for a list of observations that share sources. */
export function ListSource({ items, showPeriod = true }: { showPeriod?: boolean; items: { metric: MetricDef; obs: Observation | undefined }[] }) {
  const ids = [...new Set(items.map((i) => i.obs?.sourceId).filter((x): x is string => !!x))];
  const periods = [...new Set(items.map((i) => i.obs?.period).filter((x): x is string => !!x))];
  return ids.length ? <SourceNote sourceId={ids} period={showPeriod && periods.length === 1 ? periods[0] : null} periodType={items[0]?.metric.periodType} /> : null;
}

function ClimateTable({ items }: { items: { metric: MetricDef; obs: Observation | undefined }[] }) {
  const first = items[0]?.obs;
  const shared = first && items.every(({ obs }) => obs?.period === first.period && geoQualifier(obs) === geoQualifier(first));
  return (
    <>
      {shared && <p className="ppanel__note">{[formatPeriod(first.period, 'normals'), geoQualifier(first)].filter(Boolean).join(' · ')}</p>}
      <ObservationList items={items} showSource={false} showMeta={!shared} />
      <ListSource items={items} showPeriod={!shared} />
    </>
  );
}

/** True when the snapshot carries any climate data at all (metrics or monthly normals). */
export const hasClimateData = (core: CoreData, series: Series[] | undefined) => core.metrics.some((m) => m.category === 'climate') || climateSeries(series).length > 0;

export function ClimateSection({ core, place, series }: { core: CoreData; place: Place; series: Series[] | undefined }) {
  const normals = climateSeries(series);
  const byPlace = core.obsIndex.get(place.id);
  const station = place.climateStation;
  const spec: ChartSpec | null = normals.length
    ? {
        id: 'climate-normals',
        type: 'monthly_climate',
        title: `${place.name}: climate by month`,
        subtitle: `${normals[0].geo.name ? `${normals[0].geo.name} · ` : ''}Climate normals ${station?.normalsPeriod ?? ''}`.trim(),
        unit: 'degC',
        series: normals.map((s) => toChartSeries(s)),
        sourceIds: [...new Set(normals.map((s) => s.sourceId))],
      }
    : null;
  const winter = [
    climateMetric(core, 1, 'mean'),
    climateMetric(core, 1, 'min'),
    findMetric(core, ['clim_days_below_minus20']),
    findMetric(core, ['clim_annual_snow']),
  ];
  const summer = [climateMetric(core, 7, 'mean'), climateMetric(core, 7, 'max'), findMetric(core, ['clim_days_above_30']), findMetric(core, ['clim_annual_precip'])];
  const items = (ms: (MetricDef | undefined)[]) => ms.filter((m): m is MetricDef => !!m).map((m) => ({ metric: m, obs: byPlace?.get(m.id) }));
  const winterItems = items(winter);
  const summerItems = items(summer);
  const any = spec || [...winterItems, ...summerItems].some((i) => i.obs);

  return (
    <div className="pclimate">
      <div className="pclimate__main">
        {spec ? (
          <div className="ppanel">
            <ChartRenderer spec={spec} titleLevel={3} linkPlaces={false} />
          </div>
        ) : (
          <div className="ppanel">
            <MissingValue label="No monthly normals" reason={any ? 'Monthly normals for this place are not in the snapshot.' : 'No climate normals for this place in the snapshot.'} />
          </div>
        )}
        {station ? (
          <div className="ppanel">
            <p className="ppanel__title">Where the weather is measured</p>
            <dl className="pdl">
              <dt>Station</dt>
              <dd>{station.name}</dd>
              <dt>Climate ID</dt>
              <dd className="mono">{station.climateId}</dd>
              <dt>Distance</dt>
              <dd>{formatNumber(station.distanceKm, 0)} km from the marker point</dd>
              {station.elevationM !== undefined && (
                <>
                  <dt>Elevation</dt>
                  <dd>{formatNumber(station.elevationM, 0)} m</dd>
                </>
              )}
              <dt>Normals</dt>
              <dd>{station.normalsPeriod}</dd>
            </dl>
            <p className="ppanel__note">One station stands in for the whole area; neighbourhoods by the water or at elevation can differ.</p>
            <SourceNote sourceId={station.sourceId} period={station.normalsPeriod} periodType="normals" />
          </div>
        ) : (
          <div className="ppanel ppanel--quiet">
            <MissingValue compact label="Station not recorded" reason="The climate station used for this place is not listed in the snapshot." />
          </div>
        )}
      </div>
      <div className="pclimate__side">
        {winterItems.length > 0 && (
          <div className="ppanel">
            <p className="ppanel__title">Winter</p>
            <ClimateTable items={winterItems} />
          </div>
        )}
        {summerItems.length > 0 && (
          <div className="ppanel">
            <p className="ppanel__title">Summer and the year</p>
            <ClimateTable items={summerItems} />
          </div>
        )}
      </div>
    </div>
  );
}
