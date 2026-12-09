import { useState } from 'react';
import { useJSON } from '../../data/useJSON';
import type { DirectoryPosting } from '../../types/jobs';
import { Button } from '../ui/Button';

function DescriptionBody({ text }: { text: string }) {
  const blocks: { list: boolean; lines: string[] }[] = [];
  let startBlock = true;
  for (const line of text.split('\n')) {
    if (!line.trim()) {
      startBlock = true;
      continue;
    }
    const bullet = /^[•●]|^[-*]\s/.test(line);
    let block = blocks.at(-1);
    if (!block || block.list !== bullet || (startBlock && !bullet)) {
      block = { list: bullet, lines: [] };
      blocks.push(block);
    }
    block.lines.push(bullet ? line.replace(/^(?:[•●]|[-*]\s)\s*/, '') : line);
    startBlock = false;
  }
  return <div className="jobs__description">{blocks.map((block, index) =>
    block.list
      ? <ul key={index}>{block.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
      : <p key={index}>{block.lines.join('\n')}</p>
  )}</div>;
}

function PublishedDescription({ file, id, retry }: { file: string; id: string; retry: () => void }) {
  const { data, loading } = useJSON<{ id: string; description: string }>(file);
  if (loading) return <p role="status">Loading description…</p>;
  if (data?.id === id && data.description) return <DescriptionBody text={data.description} />;
  return <div role="status">
    <p>The description could not be loaded.</p>
    <Button size="sm" onClick={retry}>Try again</Button>
  </div>;
}

export function JobDescription({ job }: { job: DirectoryPosting }) {
  const [attempt, setAttempt] = useState(0);
  if (job.description) return <DescriptionBody text={job.description} />;
  if (job.descriptionFile) return <PublishedDescription key={attempt} file={job.descriptionFile}
    id={job.id} retry={() => setAttempt((value) => value + 1)} />;
  return <p>The source has not supplied a written description for this opening.</p>;
}
