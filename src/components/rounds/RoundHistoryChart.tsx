import { useRef, type PointerEvent } from 'react';
import { scaleUtc } from 'd3-scale';
import { valueScale } from '../../charts/axes';
import { ChartTooltip, HitLayer, Plot, SeriesKey, TipBody, useActive } from '../../charts/core';
import { formatDate, formatNumber, plural } from '../../lib/format';
import { useElementSize } from '../../lib/hooks';
import type { RoundEntry } from './model';
import '../../styles/charts.css';

const highlight = 'var(--accent)';
const context = 'var(--ink-3)';

function CutoffPlot({ rounds, category, width, height }: {
  rounds: RoundEntry[]; category: string; width: number; height: number;
}) {
  const [active, setActive] = useActive();
  const latest = rounds[0].draw;
  const earliest = rounds[rounds.length - 1].draw;
  const left = 44;
  const right = width - 16;
  const top = 18;
  const bottom = height - 26;
  const x = scaleUtc().domain([new Date(earliest.date), new Date(latest.date)]).range([left, right]);
  const { scale: y, ticks } = valueScale(rounds.map(({ draw }) => draw.crsCutoff), [bottom, top], { ticks: 4, pad: 0.04 });
  const dateTicks = x.ticks(Math.max(2, Math.floor((right - left) / 95))).filter(date => date.getUTCHours() === 0);
  const startsOfMonths = dateTicks.every(date => date.getUTCDate() === 1);
  const startsOfYears = startsOfMonths && dateTicks.every(date => date.getUTCMonth() === 0);
  const tickDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'UTC',
    year: startsOfYears || earliest.date.slice(0, 4) !== latest.date.slice(0, 4) ? 'numeric' : undefined,
    month: startsOfYears ? undefined : 'short',
    day: startsOfMonths ? undefined : 'numeric',
  });

  // Keep rapid or same-day rounds individually reachable with the chart's arrow keys.
  const points = [...rounds].reverse().map(({ id, draw }) => {
    const ax = x(new Date(draw.date));
    const ay = y(draw.crsCutoff);
    return {
      key: id, draw, ax, ay, x: ax - 9, y: ay - 9, w: 18, h: 18,
      aria: `Round ${draw.round}, ${formatDate(draw.date)}, ${draw.category}, CRS cutoff ${draw.crsCutoff}, ${formatNumber(draw.invitations)} invitations`,
    };
  });
  const selected = active === null ? undefined : points[active];
  const summary = `${plural(rounds.length, 'round')} from ${formatDate(earliest.date)} to ${formatDate(latest.date)}. ${category || 'All programs and categories'}. Round details follow in the table.`;

  function pickNearest(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - bounds.left;
    const py = event.clientY - bounds.top;
    let nearest: number | null = null;
    let distance = (event.pointerType === 'touch' ? 24 : 12) ** 2;
    points.forEach(({ ax, ay }, i) => {
      const squared = (ax - px) ** 2 + (ay - py) ** 2;
      if (squared <= distance) {
        nearest = i;
        distance = squared;
      }
    });
    setActive(nearest);
  }

  return (
    <Plot width={width} height={height} summary={summary} overlay={<>
      <div className="rounds__chart-hits" onPointerMove={pickNearest} onPointerDown={pickNearest}
        onPointerCancel={() => setActive(null)} onPointerLeave={event => { if (event.pointerType !== 'touch') setActive(null); }}>
        <HitLayer targets={points} active={active} onActive={setActive} label="Round cutoffs by date. Use the arrow keys to explore." />
      </div>
      {selected && <ChartTooltip x={selected.ax} y={selected.ay} width={width}>
        <TipBody title={`Round ${selected.draw.round} · ${formatDate(selected.draw.date)}`} sub={selected.draw.category}
          rows={[
            { key: 'crs', name: 'CRS cutoff', value: formatNumber(selected.draw.crsCutoff) },
            { key: 'invites', name: 'Invitations', value: formatNumber(selected.draw.invitations) },
          ]} />
      </ChartTooltip>}
    </>}>
      <g aria-hidden="true">
        {ticks.filter(Number.isInteger).map(tick => <g key={tick}>
          <line className="ct-grid" x1={left} x2={right} y1={y(tick)} y2={y(tick)} />
          <text className="ct-tick" x={left - 8} y={y(tick)} dy=".32em" textAnchor="end">{formatNumber(tick)}</text>
        </g>)}
        <line className="ct-base" x1={left} x2={right} y1={bottom} y2={bottom} />
        {dateTicks.map(date => <g key={date.getTime()}>
          <line className="ct-tickmark" x1={x(date)} x2={x(date)} y1={bottom} y2={bottom + 4} />
          <text className="ct-tick" x={x(date)} y={bottom + 17}
            textAnchor={x(date) > right - 25 ? 'end' : x(date) < left + 25 ? 'start' : 'middle'}>
            {earliest.date === latest.date ? formatDate(earliest.date) : tickDate.format(date)}
          </text>
        </g>)}
        {category && points.length > 1 && <polyline fill="none" stroke={highlight} strokeOpacity=".55" strokeWidth="1.5"
          points={points.map(p => `${p.ax},${p.ay}`).join(' ')} />}
        {points.map(p => <circle key={p.key} cx={p.ax} cy={p.ay}
          r={p.draw.category === latest.category ? 3.8 : 3}
          fill={p.draw.category === latest.category ? highlight : context} stroke="var(--paper)" strokeWidth=".8" />)}
        {selected && <circle cx={selected.ax} cy={selected.ay} r="6" fill="none" stroke="var(--ink)" strokeWidth="1.5" />}
      </g>
    </Plot>
  );
}

export function RoundHistoryChart({ rounds, category }: { rounds: RoundEntry[]; category: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(ref);
  const height = width < 480 ? 186 : 224;
  const latestCategory = rounds[0].draw.category;
  const mixed = rounds.some(({ draw }) => draw.category !== latestCategory);
  return (
    <figure className="chart rounds__chart" aria-labelledby="rounds-chart-title">
      <figcaption className="chart__head">
        <h2 className="chart__title" id="rounds-chart-title">CRS cutoffs over time</h2>
        <p className="chart__sub">{mixed ? 'Each point is a round. The latest round’s category is highlighted.' : 'Each point marks the cutoff for an invitation round.'}</p>
      </figcaption>
      <div ref={ref} className="chart__body" style={{ minHeight: height }}>
        {width > 0 && <CutoffPlot width={width} height={height} rounds={rounds} category={category} />}
      </div>
      <ul className="chart__legend" aria-label="Chart legend">
        <li><SeriesKey kind="dot" color={highlight} />{latestCategory}</li>
        {mixed && <li><SeriesKey kind="dot" color={context} />Other programs and categories</li>}
      </ul>
    </figure>
  );
}
