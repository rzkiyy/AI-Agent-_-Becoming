import { useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import type { PublicSummaryResponse } from '../types/becoming';
import { formatShortTimestamp, resetContextToImport } from '../lib/api';

interface StorageRoadmapViewProps {
  summary: PublicSummaryResponse;
  onResetComplete: () => Promise<void>;
}

export function StorageRoadmapView({ summary, onResetComplete }: StorageRoadmapViewProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleConfirmReset = async () => {
    setResetting(true);
    setError(null);
    setFeedback(null);
    try {
      await resetContextToImport();
      await onResetComplete();
      setConfirmOpen(false);
      setFeedback('Structured context restored to the initial January 2027 import snapshot.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset context snapshot.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-10">
      <div className="space-y-2 border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
          Storage, Privacy & Update Plan
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary">
          Clear disclosure of how your imported PERSONAL_CONTEXT document is stored today, what stays
          private on the server, what is not connected yet, and how future versions will update it.
        </p>
      </div>

      {/* Current Storage Mechanism */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">01. How Context Is Stored Today (v1.0)</h2>
        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[240px_1fr]">
            <span className="text-sm font-medium text-ink">Storage Mechanism</span>
            <span className="text-sm text-ink-secondary">
              Server-side structured JSON files stored locally inside the application workspace, outside the public frontend bundle and static assets folder.
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[240px_1fr]">
            <span className="text-sm font-medium text-ink">Active Files</span>
            <div className="space-y-1 font-mono text-xs text-ink-secondary">
              <div>server/data/personal_context.json (structured editable profile & mode)</div>
              <div>server/data/context_revisions.json (append-only revision history)</div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[240px_1fr]">
            <span className="text-sm font-medium text-ink">Raw Source Document</span>
            <span className="text-sm text-ink-secondary">
              Not imported into React components, blocked from direct HTTP requests (403), and excluded from production build artifacts.
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[240px_1fr]">
            <span className="text-sm font-medium text-ink">Gemini Backend Injection</span>
            <span className="text-sm text-ink-secondary">
              Assembled strictly server-side from sections enabled for Gemini backend use. Requests run statelessly without retaining your prompt on Gemini interaction storage.
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[240px_1fr]">
            <span className="text-sm font-medium text-ink">Current Revision</span>
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              Rev {summary.revisionNumber} · Last updated {formatShortTimestamp(summary.lastModifiedAt)}
            </span>
          </div>
        </div>
      </section>

      {/* Honest Boundaries / Not Connected */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">02. Privacy & Integration Boundaries</h2>
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs font-medium text-ink-muted">
                <th className="px-5 py-3 font-medium">Component</th>
                <th className="px-5 py-3 font-medium">Current Status</th>
                <th className="px-5 py-3 font-medium">Accurate Behavior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              <tr>
                <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">Google Docs (PERSONAL_CONTEXT)</td>
                <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-muted">Not connected</td>
                <td className="px-5 py-3.5 text-ink-secondary">
                  Initial manual import only. No live Google Docs sync or OAuth connection exists yet.
                </td>
              </tr>
              <tr>
                <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">Google Sheets (BECOMING_DATABASE)</td>
                <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-muted">Not connected</td>
                <td className="px-5 py-3.5 text-ink-secondary">
                  Academic, learning, milestone, and financial spreadsheets are not wired yet.
                </td>
              </tr>
              <tr>
                <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">Google Calendar</td>
                <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-muted">Not connected</td>
                <td className="px-5 py-3.5 text-ink-secondary">
                  Planned as read-only first; Advisor never claims to see live events or deadlines.
                </td>
              </tr>
              <tr>
                <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">Proactive Notifications</td>
                <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-muted">Manual only</td>
                <td className="px-5 py-3.5 text-ink-secondary">
                  Check-ins and briefings run only when you start them inside the Advisor tab.
                </td>
              </tr>
              <tr>
                <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">Multi-user Authentication</td>
                <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-muted">Not enabled</td>
                <td className="px-5 py-3.5 text-ink-secondary">
                  Single-user initial workspace. Add authentication before sharing or deploying publicly.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Future Update Roadmap */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">03. How Context Will Be Updated in Future Versions</h2>
        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {[
            {
              phase: 'Now · v1.0',
              title: 'Manual Review & Local Server Backup',
              desc: 'Edit extracted sections in Profile Review, track edits in the Change Log, and export a JSON backup before container rebuilds or upgrades.',
            },
            {
              phase: 'Next · v1.5',
              title: 'Authenticated Cloud Persistence',
              desc: 'Move structured context and revision history into a persistent database (such as Firestore) gated behind user sign-in so data survives deployments and stays private per account.',
            },
            {
              phase: 'Planned · v2.0',
              title: 'Google Workspace Integration (OAuth)',
              desc: 'Connect Google Docs for PERSONAL_CONTEXT sync with explicit diff approval, Google Sheets for BECOMING_DATABASE records, and read-only Google Calendar access for commitments.',
            },
            {
              phase: 'Later · v3.0',
              title: 'Proactive Triggers & Specialized Modules',
              desc: 'Add scheduled delivery for Morning Briefings and Weekly Reviews plus dedicated workflows for technical learning plans, code reviews, and evidence-based internship readiness checks.',
            },
          ].map((step) => (
            <div
              key={step.phase}
              className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[120px_240px_1fr] sm:items-baseline sm:gap-4"
            >
              <span className="font-mono text-xs text-ink-muted tabular-nums">{step.phase}</span>
              <span className="text-sm font-semibold text-ink">{step.title}</span>
              <span className="text-sm leading-relaxed text-ink-secondary">{step.desc}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Owner Actions */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">04. Backup & Snapshot Controls</h2>
        <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="text-sm font-medium text-ink">Local Workspace Persistence Notice</div>
            <p className="max-w-xl text-xs leading-relaxed text-ink-muted">
              Because v1.0 stores edits in a local server JSON file, exporting a structured backup preserves
              your verified corrections before migrating to cloud storage.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href="/api/context/export"
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export JSON Backup
            </a>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-red-200 bg-red-50/80 px-4 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100/80 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Restore Initial Import
            </button>
          </div>
        </div>

        {feedback && <p className="text-xs font-medium text-emerald-700">{feedback}</p>}
        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}
      </section>

      {/* In-app Confirmation Modal (never window.confirm) */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B2B57]/30 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-surface-elevated p-6 shadow-xl backdrop-blur-xl">
            <h3 id="reset-dialog-title" className="text-lg font-semibold text-ink">
              Restore initial imported profile?
            </h3>
            <p className="text-sm leading-relaxed text-ink-secondary">
              This resets all structured sections back to the initial January 2027 extraction. Your Change Log
              will remain intact and record the reset event.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmOpen(false)}
                className="rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-surface-subtle cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleConfirmReset()}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
              >
                {resetting ? 'Restoring...' : 'Restore Snapshot'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
