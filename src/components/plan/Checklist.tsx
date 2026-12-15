import { useState } from 'react';
import { formatDate } from '../../lib/format';
import { phases, validDay, type Checklist as Progress, type Draft, type tasksFor } from '../../model/plan';
import { Button } from '../ui/Button';
import { Select } from '../ui/Select';

interface Props {
  draft: Draft;
  tasks: ReturnType<typeof tasksFor>;
  update: (changes: Partial<Progress>) => void;
}

export function Checklist({ draft, tasks, update }: Props) {
  const [label, setLabel] = useState('');
  const [stage, setStage] = useState('0');
  const [date, setDate] = useState('');
  const today = new Date();
  const localDate = new Date(+today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  function changeDate(id: string, day: string) {
    const deadlines = { ...draft.deadlines };
    if (validDay(day)) deadlines[id] = day;
    else delete deadlines[id];
    update({ deadlines });
  }

  function remove(id: string) {
    const deadlines = { ...draft.deadlines };
    delete deadlines[id];
    update({ custom: draft.custom.filter(t => t.id !== id), done: draft.done.filter(k => k !== id), deadlines });
  }

  return <section className="plan-checklist plan-section" id="plan-checklist">
    <h2 className="h2">Your moving checklist</h2>
    <p className="plan-note">Suggested dates are planning reminders. Confirm official deadlines separately.
      <span className="plan-screen"> Edit a date to keep it fixed when the arrival date changes. Ticks and tasks save automatically.</span></p>
    <div className="plan-phases">
      {phases.map((phase, index) => {
        const group = tasks.filter(t => t.phase === index);
        return <section key={phase} className="plan-phase">
          <h3 className="h3">{phase}<span className="mono">{group.filter(t => t.complete).length} / {group.length}</span></h3>
          <ul>{group.map(({ id, label, complete, due }) => <li key={id} className={complete ? 'plan-done' : ''}>
            <label className="plan-task">
              <input type="checkbox" checked={complete} onChange={() => update({
                done: complete ? draft.done.filter(k => k !== id) : [...draft.done, id],
              })} />
              <span className="plan-print">{complete ? '[Done] ' : '[Open] '}</span>
              <span>{label}</span>
            </label>
            <div className="plan-task-controls">
              {!complete && due && due < localDate && <span className="plan-alert">Overdue</span>}
              <input className="plan-screen" type="date" aria-label={'Due date · ' + label} value={due}
                min="1000-01-01" max="9999-12-31" onChange={e => changeDate(id, e.target.value)} />
              <span className="plan-print">{due ? formatDate(due) : 'No date'}</span>
              {draft.deadlines[id] && <button className="link" aria-label={'Reset date · ' + label} onClick={() => changeDate(id, '')}>Reset date</button>}
              {id.startsWith('custom-') && <button className="link" aria-label={'Remove task · ' + label} onClick={() => remove(id)}>Remove</button>}
            </div>
          </li>)}</ul>
        </section>;
      })}
    </div>
    <form className="plan-add plan-screen" onSubmit={e => {
      e.preventDefault();
      if (!label.trim() || (date && !validDay(date))) return;
      const id = 'custom-' + crypto.randomUUID();
      update({ custom: [...draft.custom, { id, label: label.trim(), phase: Number(stage) }],
        deadlines: date ? { ...draft.deadlines, [id]: date } : draft.deadlines });
      setLabel('');
      setDate('');
    }}>
      <label className="field"><span className="label">New task</span>
        <input value={label} maxLength={140} required onChange={e => setLabel(e.target.value)} placeholder="Book a school visit" />
      </label>
      <Select label="Stage" value={stage} options={phases.map((p, i) => ({ label: p, value: String(i) }))} onChange={setStage} />
      <label className="field"><span className="label">Due date (optional)</span>
        <input type="date" value={date} min="1000-01-01" max="9999-12-31" onChange={e => setDate(e.target.value)} />
      </label>
      <Button type="submit" disabled={!label.trim()}>Add task</Button>
    </form>
  </section>;
}
