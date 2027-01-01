import type { ContextRevisionEntry } from '../types/becoming';
import { formatShortTimestamp } from '../lib/api';

interface ChangeLogViewProps {
  revisions: ContextRevisionEntry[];
  loading: boolean;
}

const ACTION_LABELS: Record<ContextRevisionEntry['action'], string> = {
  initial_import: 'Initial Import',
  update: 'Section Edit',
  mode_change: 'Mode Switch',
  reset: 'Snapshot Reset',
};

export function ChangeLogView({ revisions, loading }: ChangeLogViewProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-1 border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Context Change Log</h1>
        <p className="text-sm text-ink-secondary">
          Historical record of imports, edits, mode updates, and snapshot resets persisted in{' '}
          <span className="font-mono text-xs text-ink">server/data/context_revisions.json</span>.
          Records are never silently overwritten.
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        {loading ? (
          <div className="space-y-3 p-6">
            <div className="h-5 w-1/3 rounded bg-surface-subtle" />
            <div className="h-5 w-full rounded bg-surface-subtle" />
            <div className="h-5 w-5/6 rounded bg-surface-subtle" />
          </div>
        ) : revisions.length === 0 ? (
          <div className="p-8 text-sm text-ink-muted">No revisions recorded yet.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs font-medium text-ink-muted">
                <th className="px-5 py-3 font-medium">Rev</th>
                <th className="px-5 py-3 font-medium">Timestamp</th>
                <th className="px-5 py-3 font-medium">Section</th>
                <th className="px-5 py-3 font-medium">Type</th>
                <th className="px-5 py-3 font-medium">Summary & Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {revisions.map((rev) => (
                <tr key={rev.id} className="align-top transition-colors hover:bg-surface-subtle/60">
                  <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink tabular-nums">
                    #{rev.revisionNumber}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-muted tabular-nums">
                    {formatShortTimestamp(rev.timestamp)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">
                    {rev.sectionTitle}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-secondary">
                    {ACTION_LABELS[rev.action]}
                  </td>
                  <td className="min-w-[260px] px-5 py-3.5 text-ink-secondary">
                    <div>{rev.summary}</div>
                    {rev.note && (
                      <div className="mt-1 text-xs text-ink-muted">Note: {rev.note}</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
