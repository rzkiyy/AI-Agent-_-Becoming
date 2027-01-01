import { useState } from 'react';
import { Calendar } from 'lucide-react';
import { PROJECT_CATEGORY_LABELS, type ProjectItem } from '../types/becoming';
import { formatDateShort, getLocalDateStr } from '../lib/api';

interface CalendarPlaceholderViewProps {
  projects: ProjectItem[];
}

export function CalendarPlaceholderView({ projects }: CalendarPlaceholderViewProps) {
  const [range, setRange] = useState<'day' | 'week' | 'month'>('week');

  const todayStr = getLocalDateStr(0);
  const daysAhead = range === 'day' ? 1 : range === 'week' ? 7 : 31;
  const endStr = getLocalDateStr(daysAhead);

  const deadlines = [
    ...projects
      .filter((p) => p.deadline && p.status !== 'completed')
      .map((p) => ({
        id: `p-${p.id}`,
        title: p.name,
        source: PROJECT_CATEGORY_LABELS[p.category],
        date: p.deadline,
      })),
    ...projects.flatMap((p) =>
      p.assignments
        .filter((a) => a.deadline && a.status !== 'completed')
        .map((a) => ({
          id: `a-${a.id}`,
          title: `${a.title} (${p.name})`,
          source: 'Course Assignment',
          date: a.deadline,
        }))
    ),
  ]
    .filter((d) => d.date >= todayStr && d.date <= endStr)
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Calendar</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Tampilan jadwal dan deadline. Google Calendar belum terhubung secara live (Tahap 2).
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-2xl border border-line bg-surface p-1 shrink-0">
          {(['day', 'week', 'month'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setRange(mode)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                range === mode ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {mode === 'day' ? 'Hari' : mode === 'week' ? 'Minggu' : 'Bulan'}
            </button>
          ))}
        </div>
      </header>

      <section className="rounded-2xl border border-dashed border-line-strong bg-surface p-6">
        <div className="flex items-start gap-3">
          <Calendar className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-ink">
              Google Calendar Read-Only (Tahap 2)
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-ink-muted">
              Belum ada sinkronisasi OAuth Google Calendar, jadwal palsu, atau fitur auto-write event.
              Saat Tahap 2 diaktifkan, halaman ini akan membaca event Google Calendar secara read-only,
              menampilkan slot kosong, dan mengusulkan Morning Briefing yang dapat Anda konfirmasi, sesuaikan, lewati, atau jadwalkan ulang.
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">
          Deadline dari Projects Hub ({deadlines.length})
        </h2>
        <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {deadlines.length === 0 ? (
            <p className="p-6 text-xs text-ink-muted">
              Tidak ada deadline project atau assignment dalam rentang{' '}
              {range === 'day' ? 'hari ini' : range === 'week' ? '7 hari ke depan' : '31 hari ke depan'}.
            </p>
          ) : (
            deadlines.map((d) => (
              <div key={d.id} className="flex items-baseline justify-between gap-4 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-ink">{d.title}</div>
                  <div className="text-xs text-ink-muted">{d.source}</div>
                </div>
                <span className="whitespace-nowrap shrink-0 font-mono text-xs font-medium text-amber-800 tabular-nums">
                  {formatDateShort(d.date)}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
