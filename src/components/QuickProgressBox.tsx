import { useState } from 'react';
import { Check, Loader2, Sparkles } from 'lucide-react';
import {
  PROJECT_CATEGORY_LABELS,
  type ParsedProgressDraft,
  type ProgressLog,
  type ProjectCategory,
  type ProjectItem,
} from '../types/becoming';
import {
  apiConfirmProgress,
  apiParseProgress,
  apiSheetsConfirmProgress,
  apiSheetsParseProgress,
  SheetsClientError,
} from '../lib/api';

interface QuickProgressBoxProps {
  projects: ProjectItem[];
  geminiConfigured: boolean;
  spreadsheetId?: string | null;
  accessToken?: string | null;
  onAuthExpired?: () => void;
  onSaved: (log: ProgressLog, updatedProject: ProjectItem | null) => void;
  compact?: boolean;
}

export function QuickProgressBox({
  projects,
  geminiConfigured,
  spreadsheetId,
  accessToken,
  onAuthExpired,
  onSaved,
  compact = false,
}: QuickProgressBoxProps) {
  const isSheetsMode = Boolean(spreadsheetId && accessToken);
  const [rawInput, setRawInput] = useState('');
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [draft, setDraft] = useState<ParsedProgressDraft | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [projectName, setProjectName] = useState('');
  const [category, setCategory] = useState<ProjectCategory | 'general'>('general');
  const [completedActivity, setCompletedActivity] = useState('');
  const [obstaclesOrRemaining, setObstaclesOrRemaining] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [summary, setSummary] = useState('');
  const [updateProjectNextAction, setUpdateProjectNextAction] = useState(true);

  const applyDraft = (d: ParsedProgressDraft) => {
    setDraft(d);
    setSelectedProjectId(d.matchedProjectId ?? '');
    setProjectName(d.suggestedProjectName);
    setCategory(d.suggestedCategory);
    setCompletedActivity(d.completedActivity);
    setObstaclesOrRemaining(d.obstaclesOrRemaining);
    setNextAction(d.nextAction);
    setSummary(d.summary);
    setUpdateProjectNextAction(Boolean(d.matchedProjectId && d.nextAction));
  };

  const handleAnalyze = async () => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setError('Tuliskan perkembangan yang baru saja dikerjakan.');
      return;
    }
    setError(null);
    setSavedNotice(null);
    setParsing(true);
    try {
      const parsed = isSheetsMode && spreadsheetId && accessToken
        ? await apiSheetsParseProgress(spreadsheetId, accessToken, trimmed)
        : await apiParseProgress(trimmed);
      applyDraft(parsed);
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) {
        onAuthExpired?.();
      }
      setError(err instanceof Error ? err.message : 'Gagal menganalisis input dengan Gemini.');
    } finally {
      setParsing(false);
    }
  };

  const handleManualDraft = () => {
    const trimmed = rawInput.trim();
    setError(null);
    setSavedNotice(null);
    applyDraft({
      matchedProjectId: null,
      suggestedProjectName: 'General',
      suggestedCategory: 'general',
      completedActivity: trimmed,
      obstaclesOrRemaining: '',
      nextAction: '',
      summary: trimmed,
      note: 'Mode manual: pilih project dan lengkapi kolom sebelum menyimpan.',
    });
  };

  const handleConfirmSave = async () => {
    setError(null);
    setSaving(true);
    try {
      if (isSheetsMode && spreadsheetId && accessToken) {
        const result = await apiSheetsConfirmProgress(spreadsheetId, accessToken, {
          projectId: selectedProjectId || null,
          projectName: projectName.trim() || 'General',
          category,
          rawInput: rawInput.trim(),
          completedActivity: completedActivity.trim(),
          obstaclesOrRemaining: obstaclesOrRemaining.trim(),
          nextAction: nextAction.trim(),
          summary: summary.trim(),
          updateProjectNextAction,
        });
        if (result.saved) {
          onSaved(result.log, result.updatedProject);
          setDraft(null);
          setRawInput('');
          setSavedNotice(
            `Tersimpan ke Google Sheets TECHNICAL_PROGRESS (${result.updatedRange}).`
          );
        }
      } else {
        const result = await apiConfirmProgress({
          projectId: selectedProjectId || null,
          projectName: projectName.trim() || 'General',
          category,
          rawInput: rawInput.trim(),
          completedActivity: completedActivity.trim(),
          obstaclesOrRemaining: obstaclesOrRemaining.trim(),
          nextAction: nextAction.trim(),
          summary: summary.trim(),
          updateProjectNextAction,
        });
        if (result.saved) {
          onSaved(result.log, result.updatedProject);
          setDraft(null);
          setRawInput('');
          setSavedNotice(
            `Tersimpan ke server (${result.log.projectName}) · ${new Date(
              result.log.confirmedAt
            ).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}.`
          );
        }
      }
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) {
        onAuthExpired?.();
      }
      setError(err instanceof Error ? err.message : 'Gagal menyimpan progress log.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Quick Progress Logger</h2>
        <span className="text-xs text-ink-muted">
          Draf ditinjau & dikonfirmasi sebelum disimpan
        </span>
      </div>

      <div className="mt-3 space-y-3">
        <textarea
          rows={compact ? 2 : 3}
          value={rawInput}
          onChange={(e) => {
            setRawInput(e.target.value);
            if (savedNotice) setSavedNotice(null);
          }}
          placeholder='Contoh: "Hari ini saya menyelesaikan data preprocessing untuk project Python, tetapi masih perlu mengecek missing values."'
          className="w-full resize-none rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleManualDraft}
            className="text-xs text-ink-muted hover:text-ink cursor-pointer"
          >
            Catat manual tanpa AI
          </button>

          <button
            type="button"
            disabled={parsing || !rawInput.trim() || !geminiConfigured}
            onClick={() => void handleAnalyze()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
          >
            {parsing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Menganalisis...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Analisis Progress
              </>
            )}
          </button>
        </div>

        {!geminiConfigured && (
          <p className="text-xs font-medium text-amber-800">
            GEMINI_API_KEY belum aktif di Settings &gt; Secrets. Anda tetap bisa mencatat manual.
          </p>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2 text-xs text-red-800">
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2 text-xs text-emerald-800">
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{savedNotice}</span>
          </div>
        )}
      </div>

      {/* Confirmation Draft — NEVER saved automatically */}
      {draft && (
        <div className="mt-5 space-y-4 border-t border-line pt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="text-sm font-medium text-ink">Tinjau Draf Sebelum Simpan</div>
            <span className="text-xs font-medium text-amber-800">Belum tersimpan ke database</span>
          </div>

          {draft.note && <p className="text-xs text-ink-muted">{draft.note}</p>}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs text-ink-muted">Hubungkan ke Project</label>
              <select
                value={selectedProjectId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedProjectId(id);
                  const found = projects.find((p) => p.id === id);
                  if (found) {
                    setProjectName(found.name);
                    setCategory(found.category);
                  } else {
                    setProjectName('General');
                    setCategory('general');
                  }
                }}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
              >
                <option value="">Tanpa project terdaftar (General)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({PROJECT_CATEGORY_LABELS[p.category]})
                  </option>
                ))}
              </select>
            </div>

            {!selectedProjectId && (
              <div className="space-y-1">
                <label className="text-xs text-ink-muted">Nama Project / Label</label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-xs text-ink-muted">Aktivitas yang Selesai</label>
            <input
              type="text"
              value={completedActivity}
              onChange={(e) => setCompletedActivity(e.target.value)}
              className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs text-ink-muted">Hambatan / Pekerjaan Tersisa</label>
              <input
                type="text"
                value={obstaclesOrRemaining}
                onChange={(e) => setObstaclesOrRemaining(e.target.value)}
                placeholder="Kosongkan jika tidak ada"
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-ink-muted">Next Action</label>
              <input
                type="text"
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                placeholder="Langkah konkret berikutnya"
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-ink-muted">Ringkasan Log</label>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
            />
          </div>

          {selectedProjectId && nextAction.trim() && (
            <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={updateProjectNextAction}
                onChange={(e) => setUpdateProjectNextAction(e.target.checked)}
                className="h-4 w-4 rounded border-line-strong accent-accent"
              />
              <span>Perbarui Next Action pada project terpilih</span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => setDraft(null)}
              className="rounded-lg border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleConfirmSave()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Menyimpan...' : 'Konfirmasi & Simpan'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
