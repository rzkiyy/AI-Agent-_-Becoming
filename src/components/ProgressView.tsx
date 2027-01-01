import { useState } from 'react';
import { Loader2, Sparkles, Trash2 } from 'lucide-react';
import {
  PROJECT_CATEGORY_LABELS,
  type ProgressLog,
  type ProjectItem,
  type WeeklyReview,
} from '../types/becoming';
import {
  apiDeleteProgress,
  apiSheetsGenerateWeeklyReview,
  apiSheetsSaveWeeklyReview,
  formatDateShort,
  formatShortTimestamp,
  getLocalDateStr,
  SheetsClientError,
} from '../lib/api';
import { QuickProgressBox } from './QuickProgressBox';

interface ProgressViewProps {
  projects: ProjectItem[];
  progressLogs: ProgressLog[];
  weeklyReviews: WeeklyReview[];
  geminiConfigured: boolean;
  spreadsheetId: string | null;
  accessToken: string | null;
  missingWeeklyTab: boolean;
  onAuthExpired: () => void;
  onOpenDataConnection: () => void;
  onProgressSaved: (log: ProgressLog, updatedProject: ProjectItem | null) => void;
  onProgressDeleted: (id: string) => void;
  onWeeklyReviewSaved: (review: WeeklyReview) => void;
}

export function ProgressView({
  projects,
  progressLogs,
  weeklyReviews,
  geminiConfigured,
  spreadsheetId,
  accessToken,
  missingWeeklyTab,
  onAuthExpired,
  onOpenDataConnection,
  onProgressSaved,
  onProgressDeleted,
  onWeeklyReviewSaved,
}: ProgressViewProps) {
  const isSheetsMode = Boolean(spreadsheetId && accessToken);
  const [filterProjectId, setFilterProjectId] = useState<string>('all');
  const [error, setError] = useState<string | null>(null);

  // Weekly Wrap-up state
  const [weekStart, setWeekStart] = useState(() => getLocalDateStr(-6));
  const [weekEnd, setWeekEnd] = useState(() => getLocalDateStr(0));
  const [wGenerating, setWGenerating] = useState(false);
  const [wSaving, setWSaving] = useState(false);
  const [wError, setWError] = useState<string | null>(null);
  const [wNotice, setWNotice] = useState<string | null>(null);
  const [wDraft, setWDraft] = useState<(Omit<WeeklyReview, 'id' | 'createdAt'> & { logCount: number }) | null>(null);

  const visibleLogs = progressLogs.filter((l) =>
    filterProjectId === 'all' ? true : l.projectId === filterProjectId
  );

  const handleDelete = async (id: string) => {
    if (isSheetsMode) return;
    setError(null);
    try {
      await apiDeleteProgress(id);
      onProgressDeleted(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus log.');
    }
  };

  const handleGenerateWrapUp = async () => {
    if (!spreadsheetId || !accessToken) return;
    setWError(null);
    setWNotice(null);
    setWGenerating(true);
    try {
      const res = await apiSheetsGenerateWeeklyReview(spreadsheetId, accessToken, weekStart, weekEnd);
      setWDraft({ ...res.draft, logCount: res.logCount });
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) onAuthExpired();
      setWError(err instanceof Error ? err.message : 'Gagal menyusun Weekly Wrap-up.');
    } finally {
      setWGenerating(false);
    }
  };

  const handleSaveWrapUp = async () => {
    if (!spreadsheetId || !accessToken || !wDraft) return;
    setWError(null);
    setWNotice(null);
    setWSaving(true);
    try {
      const { logCount: _unused, ...payload } = wDraft;
      const res = await apiSheetsSaveWeeklyReview(spreadsheetId, accessToken, payload);
      if (res.saved) {
        onWeeklyReviewSaved(res.review);
        setWDraft(null);
        setWNotice(`Weekly Wrap-up tersimpan ke Google Sheets WEEKLY_REVIEW (${res.updatedRange}).`);
      }
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) onAuthExpired();
      setWError(err instanceof Error ? err.message : 'Gagal menyimpan Weekly Wrap-up.');
    } finally {
      setWSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <header className="border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Progress</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Catat perkembangan kapan saja tanpa check-in wajib. Seluruh log tersimpan hanya setelah Anda konfirmasi.
        </p>
      </header>

      <QuickProgressBox
        projects={projects}
        geminiConfigured={geminiConfigured}
        spreadsheetId={spreadsheetId}
        accessToken={accessToken}
        onAuthExpired={onAuthExpired}
        onSaved={onProgressSaved}
      />

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-ink">
            Confirmed Progress History ({visibleLogs.length})
          </h2>
          <select
            aria-label="Filter berdasarkan project"
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink"
          >
            <option value="all">Semua Project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {visibleLogs.length === 0 ? (
            <p className="p-8 text-center text-sm text-ink-muted">
              Belum ada progress log yang dikonfirmasi.
            </p>
          ) : (
            visibleLogs.map((log) => (
              <article key={log.id} className="space-y-2 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-ink-muted tabular-nums">
                      <span className="font-semibold text-ink">{log.projectName}</span>
                      <span>
                        · {log.category === 'general' ? 'General' : PROJECT_CATEGORY_LABELS[log.category]}
                      </span>
                      <span>· {formatShortTimestamp(log.confirmedAt)}</span>
                    </div>
                    <p className="mt-1.5 text-sm text-ink">{log.completedActivity}</p>
                    {log.obstaclesOrRemaining && (
                      <p className="mt-1 text-xs font-medium text-amber-800">
                        Tersisa / Hambatan: {log.obstaclesOrRemaining}
                      </p>
                    )}
                    {log.nextAction && (
                      <p className="mt-1 text-xs font-medium text-[#3647A8]">Next action: {log.nextAction}</p>
                    )}
                  </div>
                  {!isSheetsMode && (
                    <button
                      type="button"
                      aria-label="Hapus progress log"
                      onClick={() => void handleDelete(log.id)}
                      className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      </section>

      {/* Weekly Wrap-up (Google Sheets WEEKLY_REVIEW) */}
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-ink">Weekly Wrap-up</h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Disusun murni dari progress log yang benar-benar tersimpan di <code className="font-mono">TECHNICAL_PROGRESS</code> tanpa mengarang aktivitas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="date"
              aria-label="Tanggal mulai"
              value={weekStart}
              onChange={(e) => setWeekStart(e.target.value)}
              className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
            />
            <span className="text-xs text-ink-muted">s.d.</span>
            <input
              type="date"
              aria-label="Tanggal selesai"
              value={weekEnd}
              onChange={(e) => setWeekEnd(e.target.value)}
              className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
            />
            <button
              type="button"
              disabled={wGenerating || !isSheetsMode || !geminiConfigured || missingWeeklyTab}
              onClick={() => void handleGenerateWrapUp()}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              {wGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Buat Draft
            </button>
          </div>
        </div>

        {!isSheetsMode && (
          <p className="text-xs text-amber-800">
            Hubungkan Google Sheets BECOMING_DATABASE di{' '}
            <button type="button" onClick={onOpenDataConnection} className="font-semibold underline cursor-pointer">
              Data Connection
            </button>{' '}
            untuk menyimpan Weekly Wrap-up ke tab WEEKLY_REVIEW.
          </p>
        )}
        {missingWeeklyTab && isSheetsMode && (
          <p className="text-xs text-amber-800">
            Tab <code className="font-mono">WEEKLY_REVIEW</code> belum dibuat. Setujui di{' '}
            <button type="button" onClick={onOpenDataConnection} className="font-semibold underline cursor-pointer">
              Data Connection
            </button>.
          </p>
        )}

        {wNotice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2 text-xs text-emerald-800">
            {wNotice}
          </div>
        )}
        {wError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2 text-xs text-red-800">
            {wError}
          </div>
        )}

        {wDraft && (
          <div className="space-y-3 border-t border-line pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">
                Tinjau Draft ({wDraft.logCount} log terbaca pada periode ini)
              </span>
              <span className="font-medium text-amber-800">Belum tersimpan ke Sheets</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              {([
                ['activitiesCompleted', 'Aktivitas Selesai'],
                ['academicProgress', 'Progres Akademik'],
                ['individualProgress', 'Progres Project Pribadi'],
                ['groupProgress', 'Progres Tugas Kelompok'],
                ['technicalDevelopment', 'Pengembangan Teknis'],
                ['unfinishedTasks', 'Tugas Belum Selesai'],
                ['obstacles', 'Hambatan'],
                ['nextWeekPriorities', 'Prioritas Minggu Depan'],
              ] as const).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <label className="text-ink-muted">{label}</label>
                  <textarea
                    rows={2}
                    value={wDraft[key]}
                    onChange={(e) => setWDraft((prev) => (prev ? { ...prev, [key]: e.target.value } : null))}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={wSaving}
                onClick={() => setWDraft(null)}
                className="rounded-lg border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-ink-secondary cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={wSaving}
                onClick={() => void handleSaveWrapUp()}
                className="rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
              >
                {wSaving ? 'Menyimpan...' : 'Simpan ke WEEKLY_REVIEW'}
              </button>
            </div>
          </div>
        )}

        {weeklyReviews.length > 0 && (
          <div className="divide-y divide-line border-t border-line pt-2">
            {weeklyReviews.map((rev) => (
              <div key={rev.id} className="space-y-1.5 py-3.5 text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-ink tabular-nums">
                    {formatDateShort(rev.weekStart)} – {formatDateShort(rev.weekEnd)}
                  </span>
                  <span className="text-ink-muted tabular-nums">{formatShortTimestamp(rev.createdAt)}</span>
                </div>
                <p className="text-ink-secondary">{rev.activitiesCompleted}</p>
                {rev.nextWeekPriorities && (
                  <p className="font-medium text-[#3647A8]">Prioritas berikutnya: {rev.nextWeekPriorities}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
