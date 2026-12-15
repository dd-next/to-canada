import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useJSON } from '../../data/useJSON';
import { formatDate, plural } from '../../lib/format';
import type { ProgramRecord } from '../../types/contract';
import { Disclosure } from '../ui/Disclosure';
import { Select } from '../ui/Select';
import { citationLabels, type Citation } from './checks';

interface ProgramCheck extends Citation {
  programIds: string[];
  changes: { observedAt: string; topics: string[] }[];
}

function linkLabel(program: ProgramRecord, url: string) {
  const matches = (value?: string) => value?.split('#')[0] === url;
  if (matches(program.officialUrl)) return 'Program page';
  if (matches(program.status?.sourceUrl)) return 'Intake status';
  return program.links?.find(link => matches(link.url))?.label;
}

export function ProgramChecks({ programs }: { programs: Map<string, ProgramRecord> }) {
  const [open, setOpen] = useState(false);
  const [program, setProgram] = useState('');
  const [filter, setFilter] = useState('');
  const report = useJSON<Record<string, ProgramCheck>>(open ? 'program-checks.json' : null);
  const links = useMemo(() => Object.values(report.data ?? {}).flatMap(check => {
    const sources = check.programIds.map(id => programs.get(id))
      .filter((item): item is ProgramRecord => !!item && !!linkLabel(item, check.url));
    return sources.length && check.url.startsWith('https://') ? [{ check, sources }] : [];
  }).sort((a, b) => b.check.changes.length - a.check.changes.length ||
    Number(b.check.status === 'unavailable') - Number(a.check.status === 'unavailable')), [programs, report.data]);
  const results = links.filter(({ check, sources }) => (!program || sources.some(p => p.id === program))
    && (!filter || (filter === 'history' ? check.changes.length > 0 : check.status === filter)));
  const options = [...programs.values()].map(p => ({ value: p.id, label: p.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <Disclosure summary="Program page checks and changes" open={open} onOpenChange={setOpen}>
      <p className="updates__coverage-note">
        On Tuesdays and Fridays we check official program pages, intake notices and linked documents.
        Changes in wording or links are prompts to review the source. Only a human review updates the requirements in our directory.
        Website menus and formatting can trigger alerts, and content loaded by scripts can go undetected.
      </p>
      {report.loading && <p role="status">Reading program checks…</p>}
      {report.error && <p role="status">Program checks could not be loaded. Follow the official links in the directory.</p>}
      {report.data && <>
        <div className="program-checks__filters">
          <Select label="Program to check" value={program} onChange={setProgram}
            options={[{ value: '', label: 'All programs' }, ...options]} />
          <Select label="Page status" value={filter} onChange={setFilter} options={[
            { value: '', label: 'All pages' },
            { value: 'history', label: 'Has a change history' },
            { value: 'changed', label: 'Changed on latest check' },
            { value: 'unavailable', label: 'Could not be checked' },
          ]} />
        </div>
        <p className="updates__coverage-note" role="status">{plural(results.length, 'page')} shown · {links.filter(r => r.check.status === 'unavailable').length} of {links.length} unavailable across all programs</p>
        <ul className="updates__source-list program-checks">
          {results.map(({ check, sources }) => {
            const primary = sources.find(p => p.id === program) ?? sources[0];
            return <li key={check.url}>
              <div className="updates__source-heading">
                <a href={check.url} className="link" target="_blank" rel="noopener noreferrer">
                  {primary.shortName ?? primary.name} · {linkLabel(primary, check.url)}
                </a>
              </div>
              <p><strong>{citationLabels[check.status]}</strong> · {formatDate(check.checkedAt)} {check.error && ' · ' + check.error}</p>
              <p>Last readable copy {check.lastGood?.url === check.url ? formatDate(check.lastGood.checkedAt) : 'unavailable'}</p>
              {check.changes.slice().reverse().map(change => <p key={change.observedAt}>
                Change detected {formatDate(change.observedAt)} · {change.topics.join(', ') || 'Page links, wording or document'}
              </p>)}
              {sources.map(p => <p key={p.id}>
                <Link className="link" to={'/immigration/programs?program=' + encodeURIComponent(p.id)}>{p.shortName ?? p.name}</Link>
                {' · '}Reviewed {formatDate(p.lastChecked)}
              </p>)}
            </li>;
          })}
        </ul>
      </>}
    </Disclosure>
  );
}
