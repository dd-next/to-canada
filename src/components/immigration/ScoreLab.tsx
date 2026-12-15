import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getRounds } from '../rounds/model';
import { Button } from '../ui/Button';
import { Select } from '../ui/Select';
import { useJSON } from '../../data/useJSON';
import { formatDate, formatNumber } from '../../lib/format';
import { checkedAt, isStale } from '../../lib/ircc';
import { CRS_RULES, type CrsAnswers } from '../../model/crs';
import { whatIf } from '../../model/immigrationExplorer';
import type { IRCCUpdatesFeed } from '../../types/updates';
import '../../styles/immigrationExplorer.css';

const signed = (n: number) => formatNumber(n, 0, { signed: true });

function History({ score }: { score: number }) {
  const feed = useJSON<IRCCUpdatesFeed>('updates.json');
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState(5);
  const all = useMemo(() => getRounds(feed.data?.entries ?? []), [feed.data]);
  const source = feed.data?.sources.find(s => s.id === 'ircc-express-entry');
  const rows = all.filter(r => !category || r.draw.category === category);
  const categories = [...new Set(all.map(r => r.draw.category))].sort();

  return <div className="iex-stack">
    <h3 className="h3">Your {score} points against past cutoffs</h3>
    <p className="iex-note">A positive difference means your score is above that historical cutoff. Category rules, scoring changes and tie-breaks can change the result. A score alone cannot predict an invitation.</p>
    {feed.loading ? <p role="status">Loading rounds…</p> : !all.length ? <p role="alert">The round history is unavailable.</p> : <>
      <Select label="Round category" value={category} onChange={v => { setCategory(v); setLimit(5); }}
        options={[{ value: '', label: 'All categories' }, ...categories.map(value => ({ value, label: value }))]} />
      <p className="iex-note">IRCC · Last successful check {checkedAt(source?.lastSuccessfulCheckAt ?? null)}.
        {(!source || isStale(source)) && ' Recent changes may be missing.'}</p>
      <table className="data-table iex-table">
        <thead><tr><th scope="col">IRCC round</th><th scope="col" className="n">Cutoff</th><th scope="col" className="n">Gap</th></tr></thead>
        <tbody>{rows.slice(0, limit).map(({ draw, url, id }) =>
          <tr key={id}><th scope="row"><a href={url} target="_blank" rel="noreferrer">{formatDate(draw.date)} · #{draw.round}</a>
            <small>{draw.category}</small></th><td className="n">{draw.crsCutoff}</td><td className="n">{signed(score - draw.crsCutoff)}</td></tr>)}</tbody>
      </table>
      {rows.length > limit && <Button size="sm" onClick={() => setLimit(n => n + 10)}>Show more rounds</Button>}
    </>}
    <Link className="link" to="/immigration/express-entry/rounds">See all draw details and tie-breaks</Link>
  </div>;
}

export function ScoreLab({ answers, score }: { answers: CrsAnswers | null; score: number }) {
  const changes = answers ? whatIf(answers) : [];
  return <div className="iex-lab">
    {answers && <div className="iex-stack">
      <h3 className="h3">What would change your CRS?</h3>
      <p className="iex-note">Each row changes one factor. Age and all other answers stay fixed. The differences include interactions and caps, so do not add them together.</p>
      <div className="iex-total"><span>Current estimate</span><strong>{score}</strong></div>
      {changes.length ? <dl className="iex-changes">{changes.map(row => <div key={row.label}>
        <dt>{row.label}</dt><dd className="num">{row.score} ({signed(row.change)})</dd>
      </div>)}</dl> : <p>You are at the top bands for these factors.</p>}
      <p className="iex-note"><a href={CRS_RULES.criteria} target="_blank" rel="noreferrer">IRCC scoring rules</a> · Effective {formatDate(CRS_RULES.effective)} · Model checked {formatDate(CRS_RULES.checked)}</p>
    </div>}
    <History score={score} />
  </div>;
}
