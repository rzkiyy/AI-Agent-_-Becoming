import { ArrowRight, Calendar, Plus } from 'lucide-react';
import {
  PROJECT_CATEGORY_LABELS,
  type ExecutionState,
  type ProgressLog,
  type ProjectItem,
} from '../types/becoming';
import { formatDateShort } from '../lib/api';
import { QuickProgressBox } from './QuickProgressBox';

interface DashboardViewProps {
  execution: ExecutionState;
  geminiConfigured: boolean;
  spreadsheetId?: string | null;
  spreadsheetName?: string | null;
  accessToken?: string | null;
  onAuthExpired?: () => void;
  onOpenDataConnection?: () => void;
  onProgressSaved: (log: ProgressLog, updatedProject: ProjectItem | null) => void;
  onOpenCalendar: () => void;
  onOpenProjects: () => void;
  onOpenProgress: () => void;
  onOpenNewProject: () => void;
}

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

export function DashboardView({
  execution,
  geminiConfigured,
  spreadsheetId,
  spreadsheetName,
  accessToken,
  onAuthExpired,
  onOpenDataConnection,
  onProgressSaved,
  onOpenCalendar,
  onOpenProjects,
  onOpenProgress,
  onOpenNewProject,
}: DashboardViewProps) {
  const activeProjects = execution.projects.filter((p) => p.status !== 'completed');

  const todaysPriorities = [...activeProjects]
    .sort((a, b) => {
      if (PRIORITY_RANK[a.priority] !== PRIORITY_RANK[b.priority]) {
        return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      }
      if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
      if (a.deadline) return -1;
      if (b.deadline) return 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    })
    .slice(0, 4);

  // Combine project deadlines and course assignment deadlines (real data only)
  const upcomingDeadlines = [
    ...execution.projects
      .filter((p) => p.deadline && p.status !== 'completed')
      .map((p) => ({
        id: `p-${p.id}`,
        title: p.name,
        category: PROJECT_CATEGORY_LABELS[p.category],
        date: p.deadline,
      })),
    ...execution.projects.flatMap((p) =>
      p.assignments
        .filter((a) => a.deadline && a.status !== 'completed')
        .map((a) => ({
          id: `a-${a.id}`,
          title: `${a.title} (${p.name})`,
          category: 'Assignment',
          date: a.deadline,
        }))
    ),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);

  const todayFormatted = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-8">
      {/* Frosted Hero Header */}
      <header className="glass-hero-surface flex flex-col gap-4 rounded-3xl p-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-xs font-medium text-ink-muted">{todayFormatted}</div>
          <h1 className="mt-1 text-[clamp(1.6rem,2.4vw,2rem)] font-semibold tracking-[-0.025em] text-ink">
            Execution Dashboard
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Fokus hari ini, deadline terdekat, dan pencatatan progres cepat.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewProject}
          className="btn-glass-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full px-5 py-2.5 text-xs font-semibold transition-all cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Tambah Project
        </button>
      </header>

      {/* 1. Quick Progress Input — front and center */}
      <QuickProgressBox
        projects={execution.projects}
        geminiConfigured={geminiConfigured}
        spreadsheetId={spreadsheetId}
        accessToken={accessToken}
        onAuthExpired={onAuthExpired}
        onSaved={onProgressSaved}
        compact
      />

      {!spreadsheetId && onOpenDataConnection && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-800">
          <span>
            Spreadsheet <strong>BECOMING_DATABASE</strong> belum dipilih. Data saat ini masih tersimpan secara lokal sementara.
          </span>
          <button
            type="button"
            onClick={onOpenDataConnection}
            className="font-semibold underline cursor-pointer"
          >
            Connect Google Sheets
          </button>
        </div>
      )}
      {spreadsheetId && spreadsheetName && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/85 px-4 py-2.5 text-xs text-emerald-800">
          <span>
            Terhubung ke Google Sheets: <strong>{spreadsheetName}</strong>
          </span>
          {onOpenDataConnection && (
            <button type="button" onClick={onOpenDataConnection} className="font-semibold underline cursor-pointer">
              Kelola Koneksi
            </button>
          )}
        </div>
      )}

      {/* 2. Today's Schedule + Upcoming Deadlines */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col rounded-2xl border border-line bg-surface p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink">Today&apos;s Schedule</h2>
            <button
              type="button"
              onClick={onOpenCalendar}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#3647A8] hover:text-[#233282] cursor-pointer"
            >
              Calendar
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-4 flex flex-1 flex-col justify-center rounded-xl border border-dashed border-line-strong bg-white/40 p-5">
            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-ink">
                  Google Calendar belum terhubung
                </p>
                <p className="text-xs leading-relaxed text-ink-muted">
                  Integrasi read-only Google Calendar dan Morning Briefing terjadwal masuk ke Tahap 2.
                  Tidak ada jadwal palsu yang ditampilkan di sini.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col rounded-2xl border border-line bg-surface p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink">Upcoming Deadlines</h2>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {upcomingDeadlines.length} terjadwal
            </span>
          </div>
          <div className="mt-4 flex-1 divide-y divide-line border-t border-line">
            {upcomingDeadlines.length === 0 ? (
              <p className="py-6 text-xs text-ink-muted">
                Belum ada deadline tercatat. Tambahkan deadline pada mata kuliah atau project Anda.
              </p>
            ) : (
              upcomingDeadlines.map((d) => (
                <div key={d.id} className="flex items-baseline justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm text-ink">{d.title}</div>
                    <div className="text-xs text-ink-muted">{d.category}</div>
                  </div>
                  <span className="whitespace-nowrap shrink-0 font-mono text-xs font-medium text-amber-800 tabular-nums">
                    {formatDateShort(d.date)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* 3. Today's Priorities + Active Projects */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-surface p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink">Today&apos;s Priorities</h2>
            <span className="text-xs text-ink-muted">Berdasarkan prioritas & deadline</span>
          </div>
          <div className="mt-4 divide-y divide-line border-t border-line">
            {todaysPriorities.length === 0 ? (
              <div className="py-6">
                <p className="text-xs text-ink-muted">
                  Belum ada project aktif. Tambahkan project atau mata kuliah untuk memunculkan prioritas harian.
                </p>
                <button
                  type="button"
                  onClick={onOpenNewProject}
                  className="mt-3 text-xs font-semibold text-[#3647A8] hover:text-[#233282] cursor-pointer"
                >
                  + Tambah project pertama
                </button>
              </div>
            ) : (
              todaysPriorities.map((p) => (
                <div key={p.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-medium text-ink">{p.name}</span>
                    <span
                      className={`whitespace-nowrap shrink-0 text-xs font-semibold capitalize ${
                        p.priority === 'high'
                          ? 'text-amber-800'
                          : p.priority === 'medium'
                          ? 'text-[#3647A8]'
                          : 'text-ink-muted'
                      }`}
                    >
                      {p.priority}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-muted">
                    {p.nextAction ? `Next: ${p.nextAction}` : 'Belum ada next action'}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink">Active Projects</h2>
            <button
              type="button"
              onClick={onOpenProjects}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#3647A8] hover:text-[#233282] cursor-pointer"
            >
              Kelola ({activeProjects.length})
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-4 divide-y divide-line border-t border-line">
            {activeProjects.length === 0 ? (
              <p className="py-6 text-xs text-ink-muted">
                Belum ada project aktif yang tercatat.
              </p>
            ) : (
              activeProjects.slice(0, 5).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={onOpenProjects}
                  className="flex w-full items-baseline justify-between gap-4 py-3 text-left transition-colors hover:bg-surface-subtle/50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm text-ink">{p.name}</div>
                    <div className="text-xs text-ink-muted">
                      {PROJECT_CATEGORY_LABELS[p.category]}
                      {p.estimatedDuration ? ` · Est. ${p.estimatedDuration}` : ''}
                    </div>
                  </div>
                  <span className="whitespace-nowrap shrink-0 text-xs text-ink-muted capitalize">
                    {p.status.replace('_', ' ')}
                  </span>
                </button>
              ))
            )}
          </div>

          {execution.progressLogs.length > 0 && (
            <div className="mt-3 border-t border-line pt-3">
              <button
                type="button"
                onClick={onOpenProgress}
                className="text-xs text-ink-muted hover:text-ink cursor-pointer"
              >
                {execution.progressLogs.length} progress log tersimpan · Lihat riwayat →
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
