import { useEffect, useState } from 'react';
import type { JobsSnapshot } from '../../types/jobs';

const DAY = 86_400_000;

/** Keep the profile count, directory and posting detail in step as deadlines
 * pass, even when a tab stays open across a daily freshness boundary. */
export function useJobsTime(snapshot?: JobsSnapshot) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!snapshot) return;
    const checked = Date.parse(snapshot.checkedAt);
    let next = Number.isFinite(checked) ? checked + (Math.floor((now - checked) / DAY) + 1) * DAY : now + DAY;
    for (const job of snapshot.postings) {
      if (!job.validThrough) continue;
      const deadline = Date.parse(job.validThrough);
      if (deadline > now && deadline < next) next = deadline;
    }
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [snapshot, now]);
  return now;
}
