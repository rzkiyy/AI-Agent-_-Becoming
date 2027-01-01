import React, { useState } from 'react';
import { BookOpen, Lightbulb, Loader2, Pencil, Plus, Search, Sparkles, X } from 'lucide-react';
import type {
  DailyInsight,
  ProjectStatus,
  ReadingEntry,
  ReadingType,
} from '../types/becoming';
import {
  apiSheetsCreateInsight,
  apiSheetsCreateReading,
  apiSheetsUpdateInsight,
  apiSheetsUpdateReading,
  apiSuggestInsightMeta,
  formatDateShort,
  formatShortTimestamp,
  getLocalDateStr,
  SheetsClientError,
} from '../lib/api';

interface ReadingInsightsViewProps {
  spreadsheetId: string | null;
  accessToken: string | null;
  geminiConfigured: boolean;
  readings: ReadingEntry[];
  insights: DailyInsight[];
  missingReadingTab: boolean;
  missingInsightsTab: boolean;
  onOpenDataConnection: () => void;
  onAuthExpired: () => void;
  onReadingSaved: (entry: ReadingEntry, isNew: boolean) => void;
  onInsightSaved: (entry: DailyInsight, isNew: boolean) => void;
}

const READING_TYPE_LABELS: Record<ReadingType, string> = {
  book: 'Book',
  article: 'Article',
  research_paper: 'Research Paper',
  other: 'Other',
};

export function ReadingInsightsView({
  spreadsheetId,
  accessToken,
  geminiConfigured,
  readings,
  insights,
  missingReadingTab,
  missingInsightsTab,
  onOpenDataConnection,
  onAuthExpired,
  onReadingSaved,
  onInsightSaved,
}: ReadingInsightsViewProps) {
  const [subTab, setSubTab] = useState<'reading' | 'insights'>('reading');

  // Reading form state
  const [readingModalOpen, setReadingModalOpen] = useState(false);
  const [editingReading, setEditingReading] = useState<ReadingEntry | null>(null);
  const [rTitle, setRTitle] = useState('');
  const [rAuthor, setRAuthor] = useState('');
  const [rType, setRType] = useState<ReadingType>('book');
  const [rProgress, setRProgress] = useState('');
  const [rLastDate, setRLastDate] = useState('');
  const [rStatus, setRStatus] = useState<ProjectStatus>('active');
  const [rGoal, setRGoal] = useState('');
  const [rNotes, setRNotes] = useState('');
  const [rTakeaways, setRTakeaways] = useState('');
  const [rSaving, setRSaving] = useState(false);
  const [rError, setRError] = useState<string | null>(null);
  const [rNotice, setRNotice] = useState<string | null>(null);

  // Daily Insights state
  const [searchQuery, setSearchQuery] = useState('');
  const [editingInsight, setEditingInsight] = useState<DailyInsight | null>(null);
  const [iContent, setIContent] = useState('');
  const [iTitle, setITitle] = useState('');
  const [iCategory, setICategory] = useState('Reflection');
  const [iTags, setITags] = useState('');
  const [iSuggesting, setISuggesting] = useState(false);
  const [iSaving, setISaving] = useState(false);
  const [iError, setIError] = useState<string | null>(null);
  const [iNotice, setINotice] = useState<string | null>(null);

  // Confirmation dialogs for updates
  const [confirmUpdateReading, setConfirmUpdateReading] = useState(false);
  const [confirmUpdateInsight, setConfirmUpdateInsight] = useState(false);

  const isConnected = Boolean(spreadsheetId && accessToken);

  const openNewReading = () => {
    setEditingReading(null);
    setRTitle('');
    setRAuthor('');
    setRType('book');
    setRProgress('');
    setRLastDate(getLocalDateStr());
    setRStatus('active');
    setRGoal('');
    setRNotes('');
    setRTakeaways('');
    setRError(null);
    setReadingModalOpen(true);
  };

  const openEditReading = (entry: ReadingEntry) => {
    setEditingReading(entry);
    setRTitle(entry.title);
    setRAuthor(entry.author);
    setRType(entry.type);
    setRProgress(entry.currentProgress);
    setRLastDate(entry.lastReadingDate);
    setRStatus(entry.status);
    setRGoal(entry.goal);
    setRNotes(entry.notes);
    setRTakeaways(entry.keyTakeaways);
    setRError(null);
    setReadingModalOpen(true);
  };

  const executeReadingSave = async () => {
    if (!spreadsheetId || !accessToken) return;
    setRSaving(true);
    setRError(null);
    setRNotice(null);
    const payload = {
      title: rTitle.trim(),
      author: rAuthor.trim(),
      type: rType,
      currentProgress: rProgress.trim(),
      lastReadingDate: rLastDate,
      status: rStatus,
      goal: rGoal.trim(),
      notes: rNotes.trim(),
      keyTakeaways: rTakeaways.trim(),
    };
    try {
      if (editingReading) {
        const res = await apiSheetsUpdateReading(spreadsheetId, accessToken, editingReading.id, payload);
        if (res.saved && res.reading) {
          onReadingSaved(res.reading, false);
          setRNotice(`Pembaruan "${res.reading.title}" dikonfirmasi di Google Sheets (${res.updatedRange}).`);
        }
      } else {
        const res = await apiSheetsCreateReading(spreadsheetId, accessToken, payload);
        if (res.saved && res.reading) {
          onReadingSaved(res.reading, true);
          setRNotice(`Bacaan "${res.reading.title}" tersimpan ke Google Sheets (${res.updatedRange}).`);
        }
      }
      setConfirmUpdateReading(false);
      setReadingModalOpen(false);
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) onAuthExpired();
      setRError(err instanceof Error ? err.message : 'Gagal menyimpan reading progress.');
      setConfirmUpdateReading(false);
    } finally {
      setRSaving(false);
    }
  };

  const handleReadingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rTitle.trim()) {
      setRError('Judul bacaan wajib diisi.');
      return;
    }
    if (editingReading) {
      setConfirmUpdateReading(true);
    } else {
      void executeReadingSave();
    }
  };

  const handleSuggestInsightMeta = async () => {
    if (!iContent.trim()) {
      setIError('Tuliskan isi insight terlebih dahulu sebelum meminta saran AI.');
      return;
    }
    setIError(null);
    setISuggesting(true);
    try {
      const meta = await apiSuggestInsightMeta(iContent.trim());
      setITitle(meta.title);
      setICategory(meta.category);
      setITags(meta.tags);
    } catch (err) {
      setIError(err instanceof Error ? err.message : 'Gagal meminta saran judul & tag dari Gemini.');
    } finally {
      setISuggesting(false);
    }
  };

  const executeInsightSave = async () => {
    if (!spreadsheetId || !accessToken) return;
    setISaving(true);
    setIError(null);
    setINotice(null);
    const payload = {
      title: iTitle.trim() || 'Untitled Insight',
      category: iCategory.trim() || 'Reflection',
      tags: iTags.trim(),
      content: iContent.trim(),
    };
    try {
      if (editingInsight) {
        const res = await apiSheetsUpdateInsight(spreadsheetId, accessToken, editingInsight.id, payload);
        if (res.saved) {
          onInsightSaved(res.insight, false);
          setINotice(`Insight "${res.insight.title}" diperbarui di Google Sheets (${res.updatedRange}).`);
        }
      } else {
        const res = await apiSheetsCreateInsight(spreadsheetId, accessToken, payload);
        if (res.saved) {
          onInsightSaved(res.insight, true);
          setINotice(`Insight "${res.insight.title}" tersimpan ke Google Sheets (${res.updatedRange}).`);
        }
      }
      setEditingInsight(null);
      setIContent('');
      setITitle('');
      setICategory('Reflection');
      setITags('');
      setConfirmUpdateInsight(false);
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) onAuthExpired();
      setIError(err instanceof Error ? err.message : 'Gagal menyimpan insight ke Google Sheets.');
      setConfirmUpdateInsight(false);
    } finally {
      setISaving(false);
    }
  };

  const handleInsightSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!iContent.trim()) {
      setIError('Isi pemikiran atau insight tidak boleh kosong.');
      return;
    }
    if (editingInsight) {
      setConfirmUpdateInsight(true);
    } else {
      void executeInsightSave();
    }
  };

  const filteredInsights = insights.filter((ins) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      ins.title.toLowerCase().includes(q) ||
      ins.content.toLowerCase().includes(q) ||
      ins.category.toLowerCase().includes(q) ||
      ins.tags.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Reading &amp; Insights</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Catatan bacaan dan arsip pemikiran harian yang tersimpan di Google Sheets.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-2xl border border-line bg-surface p-1 shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('reading')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer ${
              subTab === 'reading' ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Reading ({readings.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('insights')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer ${
              subTab === 'insights' ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            Daily Insights ({insights.length})
          </button>
        </div>
      </header>

      {!isConnected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-800">
          <span>Hubungkan Google Sheets BECOMING_DATABASE terlebih dahulu untuk menyimpan dan membaca data.</span>
          <button
            type="button"
            onClick={onOpenDataConnection}
            className="font-semibold underline cursor-pointer"
          >
            Buka Data Connection
          </button>
        </div>
      )}

      {subTab === 'reading' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              Tab tujuan: <code className="font-mono text-ink">READING_PROGRESS</code>
            </p>
            <button
              type="button"
              disabled={!isConnected || missingReadingTab}
              onClick={openNewReading}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Tambah Bacaan
            </button>
          </div>

          {missingReadingTab && isConnected && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-800">
              Tab <code className="font-mono">READING_PROGRESS</code> belum tersedia. Setujui pembuatan tab di{' '}
              <button type="button" onClick={onOpenDataConnection} className="font-semibold underline cursor-pointer">
                Data Connection
              </button>.
            </div>
          )}

          {rNotice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs text-emerald-800">
              {rNotice}
            </div>
          )}
          {rError && !readingModalOpen && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs text-red-800">
              {rError}
            </div>
          )}

          <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {readings.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-muted">
                Belum ada bacaan tercatat di tab READING_PROGRESS.
              </div>
            ) : (
              readings.map((item) => (
                <article key={item.id} className="space-y-2 p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="text-[15px] font-semibold text-ink">{item.title}</h3>
                        <span className="text-xs font-medium text-[#3647A8]">
                          {READING_TYPE_LABELS[item.type]}
                        </span>
                        <span className="text-xs text-ink-muted capitalize">· {item.status.replace('_', ' ')}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-ink-muted">
                        {item.author || 'Penulis belum dicatat'}
                        {item.currentProgress ? ` · Progres: ${item.currentProgress}` : ''}
                        {item.lastReadingDate ? ` · Terakhir baca: ${formatDateShort(item.lastReadingDate)}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!isConnected || missingReadingTab}
                      aria-label={`Edit ${item.title}`}
                      onClick={() => openEditReading(item)}
                      className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer disabled:opacity-40"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  {item.notes && <p className="text-xs leading-relaxed text-ink-secondary">{item.notes}</p>}
                  {item.keyTakeaways && (
                    <p className="rounded-xl bg-white/45 px-3.5 py-2 text-xs leading-relaxed text-ink">
                      <span className="font-semibold text-[#3647A8]">Key takeaways:</span> {item.keyTakeaways}
                    </p>
                  )}
                </article>
              ))
            )}
          </div>
        </section>
      )}

      {subTab === 'insights' && (
        <section className="space-y-6">
          {missingInsightsTab && isConnected && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-800">
              Tab <code className="font-mono">DAILY_INSIGHTS</code> belum tersedia. Setujui pembuatan tab di{' '}
              <button type="button" onClick={onOpenDataConnection} className="font-semibold underline cursor-pointer">
                Data Connection
              </button>.
            </div>
          )}

          {/* Composer */}
          <form onSubmit={handleInsightSubmit} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">
                {editingInsight ? `Edit Insight: ${editingInsight.title}` : 'Tulis Daily Insight Baru'}
              </h2>
              <button
                type="button"
                disabled={iSuggesting || !iContent.trim() || !geminiConfigured}
                onClick={() => void handleSuggestInsightMeta()}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-[#3647A8] hover:bg-surface-subtle disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                {iSuggesting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Bantu Judul &amp; Tag
              </button>
            </div>

            <textarea
              rows={4}
              value={iContent}
              onChange={(e) => setIContent(e.target.value)}
              placeholder="Tuliskan pemikiran, pelajaran, atau refleksi asli Anda hari ini..."
              className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={iTitle}
                onChange={(e) => setITitle(e.target.value)}
                placeholder="Judul insight"
                className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
              />
              <input
                type="text"
                value={iCategory}
                onChange={(e) => setICategory(e.target.value)}
                placeholder="Kategori (cth. Learning)"
                className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
              />
              <input
                type="text"
                value={iTags}
                onChange={(e) => setITags(e.target.value)}
                placeholder="Tags (pisahkan koma)"
                className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
              />
            </div>

            {iNotice && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2 text-xs text-emerald-800">
                {iNotice}
              </div>
            )}
            {iError && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2 text-xs text-red-800">
                {iError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5">
              {editingInsight && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingInsight(null);
                    setIContent('');
                    setITitle('');
                    setICategory('Reflection');
                    setITags('');
                  }}
                  className="rounded-lg border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                >
                  Batal Edit
                </button>
              )}
              <button
                type="submit"
                disabled={iSaving || !isConnected || missingInsightsTab || !iContent.trim()}
                className="rounded-full bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                {iSaving ? 'Menyimpan...' : editingInsight ? 'Perbarui Insight' : 'Simpan ke Sheets'}
              </button>
            </div>
          </form>

          {/* Search & Historical Archive */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-ink">
                Arsip Daily Insights ({filteredInsights.length})
              </h3>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari judul, isi, atau tag..."
                  className="w-full rounded-full border border-line bg-surface pl-8 pr-3 py-1.5 text-xs text-ink placeholder:text-ink-muted"
                />
              </div>
            </div>

            <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {filteredInsights.length === 0 ? (
                <div className="p-8 text-center text-xs text-ink-muted">
                  {insights.length === 0
                    ? 'Belum ada Daily Insight tersimpan di tab DAILY_INSIGHTS.'
                    : 'Tidak ada insight yang cocok dengan kata kunci pencarian.'}
                </div>
              ) : (
                filteredInsights.map((ins) => (
                  <article key={ins.id} className="space-y-2 p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h4 className="text-[15px] font-semibold text-ink">{ins.title}</h4>
                          <span className="text-xs font-medium text-[#3647A8]">{ins.category}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-ink-muted tabular-nums">
                          {formatShortTimestamp(ins.createdAt)}
                          {ins.tags ? ` · Tags: ${ins.tags}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!isConnected || missingInsightsTab}
                        aria-label={`Edit insight ${ins.title}`}
                        onClick={() => {
                          setEditingInsight(ins);
                          setITitle(ins.title);
                          setICategory(ins.category);
                          setITags(ins.tags);
                          setIContent(ins.content);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer disabled:opacity-40"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-secondary">
                      {ins.content}
                    </p>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {/* Reading Create / Edit Modal */}
      {readingModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B2B57]/30 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setReadingModalOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface-elevated p-6 shadow-xl backdrop-blur-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-ink">
                {editingReading ? 'Edit Bacaan' : 'Tambah Bacaan Baru'}
              </h2>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setReadingModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleReadingSubmit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Judul</label>
                  <input
                    type="text"
                    value={rTitle}
                    onChange={(e) => setRTitle(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Penulis (opsional)</label>
                  <input
                    type="text"
                    value={rAuthor}
                    onChange={(e) => setRAuthor(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Jenis</label>
                  <select
                    value={rType}
                    onChange={(e) => setRType(e.target.value as ReadingType)}
                    className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink"
                  >
                    <option value="book">Book</option>
                    <option value="article">Article</option>
                    <option value="research_paper">Research Paper</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Status</label>
                  <select
                    value={rStatus}
                    onChange={(e) => setRStatus(e.target.value as ProjectStatus)}
                    className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink"
                  >
                    <option value="planned">Planned</option>
                    <option value="active">Active</option>
                    <option value="on_hold">On Hold</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Progres</label>
                  <input
                    type="text"
                    value={rProgress}
                    onChange={(e) => setRProgress(e.target.value)}
                    placeholder="cth. Bab 2 / hal. 45"
                    className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Terakhir Baca</label>
                  <input
                    type="date"
                    value={rLastDate}
                    onChange={(e) => setRLastDate(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 font-mono text-xs text-ink"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-ink-muted">Goal (opsional)</label>
                <input
                  type="text"
                  value={rGoal}
                  onChange={(e) => setRGoal(e.target.value)}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-ink-muted">Catatan</label>
                <textarea
                  rows={2}
                  value={rNotes}
                  onChange={(e) => setRNotes(e.target.value)}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-ink-muted">Key Takeaways</label>
                <textarea
                  rows={2}
                  value={rTakeaways}
                  onChange={(e) => setRTakeaways(e.target.value)}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              {rError && <div role="alert" className="text-xs font-medium text-red-700">{rError}</div>}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setReadingModalOpen(false)}
                  className="rounded-lg border border-line bg-canvas px-4 py-2 text-xs font-medium text-ink-secondary cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={rSaving}
                  className="rounded-full bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  {rSaving ? 'Menyimpan...' : editingReading ? 'Lanjut Konfirmasi Update' : 'Simpan ke Sheets'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation dialog for Updating Reading */}
      {confirmUpdateReading && editingReading && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1B2B57]/35 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-surface-elevated p-6 shadow-xl">
            <h3 className="text-base font-semibold text-ink">Perbarui baris di READING_PROGRESS?</h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Perubahan akan menimpa baris untuk <strong>{editingReading.title}</strong> (ID: <code className="font-mono">{editingReading.id.slice(0, 8)}</code>) di Google Sheets.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button type="button" disabled={rSaving} onClick={() => setConfirmUpdateReading(false)} className="rounded-lg border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-ink-secondary cursor-pointer">Batal</button>
              <button type="button" disabled={rSaving} onClick={() => void executeReadingSave()} className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer">
                {rSaving ? 'Menyimpan...' : 'Ya, Perbarui'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation dialog for Updating Insight */}
      {confirmUpdateInsight && editingInsight && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1B2B57]/35 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-surface-elevated p-6 shadow-xl">
            <h3 className="text-base font-semibold text-ink">Perbarui baris di DAILY_INSIGHTS?</h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Perubahan akan menimpa baris untuk <strong>{editingInsight.title}</strong> di Google Sheets.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button type="button" disabled={iSaving} onClick={() => setConfirmUpdateInsight(false)} className="rounded-lg border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-ink-secondary cursor-pointer">Batal</button>
              <button type="button" disabled={iSaving} onClick={() => void executeInsightSave()} className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer">
                {iSaving ? 'Menyimpan...' : 'Ya, Perbarui'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
