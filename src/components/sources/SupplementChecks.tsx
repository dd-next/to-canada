import type { SourceCheck } from '../../types/contract';
import { formatDate } from '../../lib/format';
import receipts from '../../data/supplement-checks.json';
import { supplementSources, verificationGroup } from '../../data/supplementSources';
import { safetyYear } from '../../data/safety';

interface Receipt {
  title: string;
  checkedAt: string;
  lastSuccessfulCheckAt: string | null;
  detail: string;
  status: string;
}

const checks: Record<string, Receipt> = receipts;
const labels: Record<string, string> = {
  current: 'Matched', failed: 'Could not verify', updated: 'Updated', review: 'Review required',
};

export function supplementalChecks(): SourceCheck[] {
  return supplementSources.map(source => {
    const key = verificationGroup.get(source.id);
    const receipt = key ? checks[key] : undefined;
    const annual = key === 'safety' && receipt && ['current', 'updated'].includes(receipt.status);
    const status = receipt?.status === 'failed' ? 'failed' : receipt?.status === 'review' ? 'unknown'
      : key === 'allocations' ? 'manual_update_required' : annual ? 'current' : 'static';
    return {
      sourceId: source.id, title: source.title, status,
      ourPeriod: annual ? String(safetyYear) : source.referencePeriod ?? null,
      latestPeriod: annual ? String(safetyYear) : null, latestRelease: annual ? source.releaseDate ?? null : null,
      checkedAt: receipt?.checkedAt ?? source.retrievedAt,
      lastSuccessfulCheckAt: receipt ? receipt.lastSuccessfulCheckAt : source.retrievedAt,
      note: receipt?.detail ?? 'Verified during the fixed-edition import.',
    };
  });
}

export function SupplementChecks() {
  const rows = Object.values(checks);
  const issues = rows.filter(r => r.status === 'failed' || r.status === 'review').length;
  return (
    <details className="source-checks" open={issues > 0}>
      <summary>Additional publisher checks · {rows.length} datasets · {issues} requiring attention</summary>
      <p>Weekly checks compare published files and validate coverage. Unchanged files keep their original retrieval dates.
        Changes to health or study permit definitions require review before switching editions.</p>
      <ul className="source-checks__list">
        {rows.map(r => <li key={r.title}>
          <strong>{r.title} · {labels[r.status]}</strong>
          <p>Attempted {formatDate(r.checkedAt)} · Last successful check {r.lastSuccessfulCheckAt ? formatDate(r.lastSuccessfulCheckAt) : 'not recorded'}</p>
          <p>{r.detail}</p>
        </li>)}
      </ul>
    </details>
  );
}
