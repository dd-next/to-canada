import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../ui/Button';
import { setPlanPicks, usePlanPicks, type PlanPick } from './picks';

export function SavePick(pick: PlanPick) {
  const picks = usePlanPicks();
  const [temporary, setTemporary] = useState(false);
  const other = picks.filter(row => row.kind !== pick.kind || row.id !== pick.id);
  const saved = picks.length > other.length;
  const action = saved ? 'Remove from plan' : 'Save to plan';
  return (
    <>
      <Button size="sm" aria-pressed={saved} aria-label={action + ' · ' + pick.label}
        onClick={() => setTemporary(!setPlanPicks(saved ? other : [...other, pick]))}>
        {action}
      </Button>
      {saved && <Link className="link" to="/plan">My Canada Plan →</Link>}
      {temporary && <span role="status">Storage unavailable. This change lasts for this visit only.</span>}
    </>
  );
}
