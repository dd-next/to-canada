import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getRounds, filterRounds, type RoundEntry } from '../components/rounds/model';
import { RoundHistoryChart } from '../components/rounds/RoundHistoryChart';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Icon } from '../components/ui/Icon';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Select } from '../components/ui/Select';
import { Stat } from '../components/ui/Stat';
import { useJSON } from '../data/useJSON';
import { usePageTitle } from '../lib/hooks';
import { formatDate, formatNumber, plural } from '../lib/format';
import { checkedAt, isStale } from '../lib/ircc';
import { useUrlState } from '../lib/state';
import type { IRCCUpdatesFeed } from '../types/updates';
import '../styles/rounds.css';

const OFFICIAL_ROUNDS = 'https://www.canada.ca/en/immigration-refugees-citizenship/corporate/mandate/policies-operational-instructions-agreements/ministerial-instructions/express-entry-rounds.html';
const PAGE_SIZE = 20;

function filterOptions(allLabel: string, values: string[], selected: string) {
  const options = [{ value: '', label: allLabel }, ...values.map(value => ({ value, label: value }))];
  if (selected && !values.includes(selected)) options.push({ value: selected, label: `${selected} (outside this snapshot)` });
  return options;
}

function LatestRound({ entry, filtered }: { entry: RoundEntry; filtered: boolean }) {
  const { draw, url } = entry;
  return (
    <section className="rounds__latest" aria-labelledby="rounds-latest-title">
      <h2 className="label" id="rounds-latest-title">{filtered ? 'Latest matching round' : 'Latest round'}</h2>
      <div>
        <h3 className="h3">{draw.category}</h3>
        <time dateTime={draw.date}>{formatDate(draw.date)}</time>
      </div>
      <div className="rounds__numbers">
        <Stat label="CRS cutoff" value={draw.crsCutoff} unit="count" badges={false} />
        <Stat label="Invitations" value={draw.invitations} unit="count" badges={false} />
      </div>
      {draw.tieBreaking && <p className="rounds__tie">Tie-break · {draw.tieBreaking}</p>}
      <a className="rounds__external" href={url} target="_blank" rel="noopener noreferrer">
        Round {draw.round} at IRCC <Icon name="arrowUpRight" size={15} />
      </a>
    </section>
  );
}

function RoundTable({ rounds }: { rounds: RoundEntry[] }) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const table = useRef<HTMLTableElement>(null);
  const nextFocus = useRef<number | null>(null);
  const visible = rounds.slice(0, limit);
  useLayoutEffect(() => {
    if (nextFocus.current === null) return;
    table.current?.tBodies[0].rows[nextFocus.current]?.querySelector('a')?.focus();
    nextFocus.current = null;
  }, [limit]);
  return (
    <section className="rounds__archive" aria-labelledby="rounds-table-title">
      <div className="rounds__archive-head">
        <h2 className="h3" id="rounds-table-title">Round details</h2>
        <p role="status">{plural(rounds.length, 'round')} · Newest first</p>
      </div>
      <table ref={table} className="data-table rounds__table" id="rounds-table" aria-labelledby="rounds-table-title">
        <thead>
          <tr>
            <th scope="col">Round &amp; date</th>
            <th scope="col" className="rounds__category-col">Program or category</th>
            <th scope="col" className="n">CRS cutoff</th>
            <th scope="col" className="n">Invitations</th>
          </tr>
        </thead>
        <tbody>
          {visible.map(({ id, draw, url }) => <tr key={id}>
            <th scope="row">
              <a href={url} className="rounds__external" target="_blank" rel="noopener noreferrer" aria-label={`Round ${draw.round} at IRCC`}>
                #{draw.round} <Icon name="arrowUpRight" size={13} />
              </a>
              <time dateTime={draw.date}>{formatDate(draw.date)}</time>
              <span className="rounds__mobile-category">{draw.category}</span>
              {draw.tieBreaking && <span className="rounds__tie">Tie-break · {draw.tieBreaking}</span>}
            </th>
            <td className="rounds__category-col">{draw.category}</td>
            <td className="n rounds__cutoff">{formatNumber(draw.crsCutoff)}</td>
            <td className="n">{formatNumber(draw.invitations)}</td>
          </tr>)}
        </tbody>
      </table>
      {rounds.length > PAGE_SIZE && <div className="rounds__more">
        <p role="status">Showing {formatNumber(visible.length)} of {plural(rounds.length, 'round')}</p>
        {visible.length < rounds.length && <Button onClick={event => {
          if (event.detail === 0) nextFocus.current = visible.length;
          setLimit(count => count + PAGE_SIZE);
        }} aria-controls="rounds-table">
          Show more rounds
        </Button>}
      </div>}
    </section>
  );
}

export default function ExpressEntryRoundsPage() {
  const title = 'Express Entry rounds';
  usePageTitle(title);
  const feed = useJSON<IRCCUpdatesFeed>('updates.json');
  const [params, update] = useUrlState();
  const category = params.get('category') ?? '';
  const year = params.get('year') ?? '';
  const filtering = Boolean(category || year);
  const clear = () => update({ category: null, year: null });
  const source = feed.data?.sources.find(s => s.id === 'ircc-express-entry');
  const rounds = useMemo(() => getRounds(feed.data?.entries ?? []), [feed.data]);
  const categories = useMemo(() => [...new Set(rounds.map(({ draw }) => draw.category))].sort((a, b) => a.localeCompare(b, 'en')), [rounds]);
  const years = useMemo(() => [...new Set(rounds.map(({ draw }) => draw.date.slice(0, 4)))], [rounds]);
  const filtered = useMemo(() => filterRounds(rounds, category, year), [rounds, category, year]);
  const selection = JSON.stringify([category, year]);

  return (
    <div className="page rounds">
      <SectionHeader level={1} kicker="Immigration, Refugees and Citizenship Canada" title={title}
        dek="The CRS cutoff is the lowest Comprehensive Ranking System score among the candidates invited in a round."
        actions={<div className="rounds__source">
          <a className="rounds__external" href={source?.url ?? OFFICIAL_ROUNDS} target="_blank" rel="noopener noreferrer">
            IRCC rounds of invitations <Icon name="arrowUpRight" size={15} />
          </a>
          {source?.coverageStart && source.coverageEnd && <span>Coverage · {formatDate(source.coverageStart)} – {formatDate(source.coverageEnd)}</span>}
          {source?.lastSuccessfulCheckAt && <span>Last successful check · <time dateTime={source.lastSuccessfulCheckAt}>{checkedAt(source.lastSuccessfulCheckAt)}</time></span>}
        </div>} />

      {feed.loading && <p className="rounds__message" role="status">Loading Express Entry rounds…</p>}
      {feed.error && <div role="alert"><EmptyState title="Round history could not be loaded">Try reloading the page or open the official IRCC round notices above.</EmptyState></div>}
      {feed.data && <>
        {(!source || isStale(source)) && <p className="rounds__warning" role="status">
          {source?.status === 'failed' ? 'The latest IRCC source check failed.' : source?.lastSuccessfulCheckAt ? 'The last successful IRCC check was more than 24 hours ago.' : 'No successful IRCC source check is recorded.'}
          {' '}Recent rounds or corrections may be missing from this snapshot.
        </p>}
        {rounds.length === 0 ? <EmptyState title="No rounds in this snapshot">Visit the IRCC rounds of invitations for the official history.</EmptyState> : <>
          <section className="rounds__filters" aria-label="Filter Express Entry rounds">
            <Select label="Program or category" value={category} onChange={value => update({ category: value || null })}
              options={filterOptions('All programs and categories', categories, category)} />
            <Select label="Round year" value={year} onChange={value => update({ year: value || null })}
              options={filterOptions('All years', years, year)} />
            {filtering && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
          </section>
          {filtered.length === 0 ? <div role="status"><EmptyState title="No rounds match these filters">Try a different program, category or year.</EmptyState></div> : <>
            <div className="rounds__overview">
              <RoundHistoryChart key={selection} rounds={filtered} category={category} />
              <LatestRound entry={filtered[0]} filtered={filtering} />
            </div>
            <p className="rounds__note">At the cutoff score, IRCC can use the date and time a profile was submitted to break ties. Earlier profiles take priority. Times appear as published where available. Selection criteria and CRS scoring rules can change between rounds.</p>
            <RoundTable key={selection} rounds={filtered} />
          </>}
        </>}
      </>}
    </div>
  );
}
