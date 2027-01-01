import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  FlaskConical,
  FolderOpen,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  Unplug,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { SheetsInspectionResult } from '../types/becoming';
import {
  apiInspectSpreadsheet,
  apiSetupApprovedTabs,
  apiSheetsRunSelfTest,
  formatShortTimestamp,
  SheetsClientError,
} from '../lib/api';
import { openSpreadsheetPicker } from '../lib/googlePicker';
import { GoogleSignInButton } from './GoogleSignInButton';

interface DataConnectionViewProps {
  user: User | null;
  accessToken: string | null;
  inspection: SheetsInspectionResult | null;
  savedSpreadsheetId: string | null;
  savedSpreadsheetName: string | null;
  isSigningIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onAuthExpired: () => void;
  onSpreadsheetConnected: (inspection: SheetsInspectionResult) => Promise<void>;
  onDisconnectSpreadsheet: () => Promise<void>;
}

export function DataConnectionView({
  user,
  accessToken,
  inspection,
  savedSpreadsheetId,
  savedSpreadsheetName,
  isSigningIn,
  onSignIn,
  onSignOut,
  onAuthExpired,
  onSpreadsheetConnected,
  onDisconnectSpreadsheet,
}: DataConnectionViewProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [selfTestModalOpen, setSelfTestModalOpen] = useState(false);
  const [selfTestReport, setSelfTestReport] = useState<{
    ok: boolean;
    steps: { name: string; ok: boolean; detail: string }[];
    testRecordId: string | null;
  } | null>(null);

  const handlePickSpreadsheet = async () => {
    if (!accessToken) return;
    setError(null);
    setNotice(null);
    setSelfTestReport(null);
    setBusy(true);
    try {
      const picked = await openSpreadsheetPicker(accessToken);
      if (!picked) {
        setBusy(false);
        return;
      }
      const result = await apiInspectSpreadsheet(picked.id, accessToken);
      await onSpreadsheetConnected(result);
      setNotice(
        result.allTabsPresent
          ? `Terhubung ke "${result.spreadsheetName}". Semua 8 tab wajib tersedia.`
          : `Terhubung ke "${result.spreadsheetName}". Ditemukan ${result.missingTabs.length} tab yang belum ada — silakan tinjau sebelum menyetujui pembuatan.`
      );
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) {
        onAuthExpired();
      }
      setError(err instanceof Error ? err.message : 'Gagal memilih atau memeriksa spreadsheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleReinspect = async () => {
    const id = inspection?.spreadsheetId || savedSpreadsheetId;
    if (!accessToken || !id) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const result = await apiInspectSpreadsheet(id, accessToken);
      await onSpreadsheetConnected(result);
      setNotice(`Struktur "${result.spreadsheetName}" berhasil diperiksa ulang.`);
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) {
        onAuthExpired();
      }
      setError(err instanceof Error ? err.message : 'Gagal membaca metadata spreadsheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveSetupTabs = async () => {
    if (!accessToken || !inspection) return;
    const missingTabs = inspection.missingTabs;
    const emptyHeaderTabs = inspection.tabs
      .filter((t) => t.exists && t.hasEmptyHeaderRow)
      .map((t) => t.title);
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiSetupApprovedTabs(
        inspection.spreadsheetId,
        accessToken,
        missingTabs,
        emptyHeaderTabs
      );
      await onSpreadsheetConnected(res.inspection);
      setApproveModalOpen(false);
      setNotice(
        `Struktur spreadsheet "${res.inspection.spreadsheetName}" telah diperbarui sesuai persetujuan Anda.`
      );
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) {
        onAuthExpired();
      }
      setError(err instanceof Error ? err.message : 'Gagal menyiapkan tab di Google Sheets.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunSelfTest = async () => {
    if (!accessToken || !inspection) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const report = await apiSheetsRunSelfTest(inspection.spreadsheetId, accessToken);
      setSelfTestReport(report);
      setSelfTestModalOpen(false);
      if (report.ok) {
        setNotice('Pengujian Read → Create → Read-back → Update di Google Sheets berhasil dikonfirmasi.');
        const refreshed = await apiInspectSpreadsheet(inspection.spreadsheetId, accessToken);
        await onSpreadsheetConnected(refreshed);
      } else {
        setError('Sebagian langkah pengujian gagal. Lihat detail di bawah.');
      }
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) {
        onAuthExpired();
      }
      setError(err instanceof Error ? err.message : 'Gagal menjalankan pengujian langsung.');
      setSelfTestModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setNotice(null);
    setSelfTestReport(null);
    setBusy(true);
    try {
      await onDisconnectSpreadsheet();
      setNotice('Koneksi spreadsheet diputus. Data di file Google Sheets Anda tidak dihapus.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memutus koneksi.');
    } finally {
      setBusy(false);
    }
  };

  const needsSetupCount = inspection
    ? inspection.missingTabs.length +
      inspection.tabs.filter((t) => t.exists && t.hasEmptyHeaderRow).length
    : 0;

  return (
    <div className="space-y-6">
      {/* Connection Card */}
      <section className="rounded-2xl border border-line bg-surface p-6 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#3647A8]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-ink">Google Sheets (BECOMING_DATABASE)</h2>
            </div>
            <p className="max-w-xl text-xs leading-relaxed text-ink-secondary">
              Pilih spreadsheet milik Anda melalui Google Picker. Aplikasi tidak membuat spreadsheet baru,
              tidak menebak Spreadsheet ID, dan tidak meminta akses publik.
            </p>
          </div>

          {!accessToken ? (
            <GoogleSignInButton onClick={onSignIn} disabled={isSigningIn} />
          ) : (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePickSpreadsheet()}
                className="btn-glass-white inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Connect Google Sheets
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Keluar
              </button>
            </div>
          )}
        </div>

        {/* Status Grid */}
        <div className="grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-3 text-xs">
          <div className="rounded-xl border border-line bg-canvas/70 px-4 py-3">
            <div className="text-ink-muted">Akun Google</div>
            <div className="mt-1 font-medium text-ink truncate">
              {user?.email || 'Belum masuk'}
            </div>
          </div>
          <div className="rounded-xl border border-line bg-canvas/70 px-4 py-3">
            <div className="text-ink-muted">Spreadsheet Terhubung</div>
            <div className="mt-1 font-medium text-ink truncate">
              {inspection?.spreadsheetName || savedSpreadsheetName || 'Belum dipilih'}
            </div>
            {(inspection?.spreadsheetId || savedSpreadsheetId) && (
              <div className="mt-0.5 truncate font-mono text-[10px] text-ink-muted">
                ID: {inspection?.spreadsheetId || savedSpreadsheetId}
              </div>
            )}
          </div>
          <div className="rounded-xl border border-line bg-canvas/70 px-4 py-3">
            <div className="text-ink-muted">Status Koneksi</div>
            <div className="mt-1 flex items-center gap-1.5 font-medium">
              {accessToken && inspection ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span className="text-emerald-700">
                    Terhubung · {formatShortTimestamp(inspection.checkedAt)}
                  </span>
                </>
              ) : accessToken ? (
                <>
                  <TriangleAlert className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                  <span className="text-amber-800">Pilih file via Google Picker</span>
                </>
              ) : (
                <span className="text-ink-muted">Belum terhubung</span>
              )}
            </div>
          </div>
        </div>

        {/* Security Note */}
        <div className="flex items-start gap-2.5 rounded-xl border border-line bg-white/45 px-4 py-3 text-xs text-ink-secondary">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#3647A8]" aria-hidden="true" />
          <p className="leading-relaxed">
            Akses sesi Google hanya disimpan sementara di memori browser (tidak disimpan di localStorage,
            sessionStorage, maupun file server) dan diteruskan ke backend Express untuk memanggil Google Sheets API.
          </p>
        </div>

        {/* Action row when connected */}
        {accessToken && (inspection || savedSpreadsheetId) && (
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleReinspect()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-subtle cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
              Periksa Ulang Tab
            </button>
            {inspection && (
              <button
                type="button"
                disabled={busy || inspection.missingTabs.includes('TECHNICAL_PROGRESS')}
                onClick={() => setSelfTestModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-[#3647A8] hover:bg-surface-subtle cursor-pointer disabled:opacity-50"
              >
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                Uji Koneksi CRUD
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDisconnect()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/80 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-100/80 cursor-pointer disabled:opacity-50"
            >
              <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
              Putuskan Koneksi
            </button>
          </div>
        )}

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs font-medium text-emerald-800">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-800">
            {error}
          </div>
        )}
      </section>

      {/* Self-Test Report */}
      {selfTestReport && (
        <section className="rounded-2xl border border-line bg-surface p-6 space-y-3">
          <h3 className="text-sm font-semibold text-ink">Hasil Pengujian Langsung Google Sheets</h3>
          <div className="divide-y divide-line border-t border-b border-line">
            {selfTestReport.steps.map((step) => (
              <div key={step.name} className="flex items-start justify-between gap-4 py-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-ink">{step.name}</div>
                  <div className="mt-0.5 text-ink-secondary">{step.detail}</div>
                </div>
                <span
                  className={`whitespace-nowrap shrink-0 font-semibold ${
                    step.ok ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {step.ok ? 'Berhasil' : 'Gagal'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 8-Tab Inspection Table */}
      {inspection && (
        <section className="rounded-2xl border border-line bg-surface p-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-ink">Pemeriksaan 8 Tab Wajib</h3>
              <p className="mt-0.5 text-xs text-ink-secondary">
                {inspection.presentTabs.length}/8 tab ditemukan di &ldquo;{inspection.spreadsheetName}&rdquo;.
                Aplikasi tidak akan membuat atau mengubah tab sebelum Anda menyetujuinya.
              </p>
            </div>
            {needsSetupCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setApproveModalOpen(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer disabled:opacity-50"
              >
                Setujui &amp; Siapkan ({needsSetupCount})
              </button>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-white/40 text-ink-muted">
                  <th className="px-4 py-2.5 font-medium">Nama Tab</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Header Kolom Baris 1</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {inspection.tabs.map((t) => (
                  <tr key={t.title} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-medium text-ink">
                      {t.title}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {!t.exists ? (
                        <span className="font-medium text-amber-800">Belum ada</span>
                      ) : t.hasEmptyHeaderRow ? (
                        <span className="font-medium text-amber-800">Header kosong</span>
                      ) : t.missingHeaders.length > 0 ? (
                        <span className="font-medium text-amber-800">Ada kolom belum cocok</span>
                      ) : (
                        <span className="font-medium text-emerald-700">Siap</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">
                      {t.exists ? (
                        t.actualHeaders.length > 0 ? (
                          <span className="font-mono text-[11px]">{t.actualHeaders.join(', ')}</span>
                        ) : (
                          <span>Belum ada header — disarankan: <code className="font-mono text-[11px]">{t.expectedHeaders.join(', ')}</code></span>
                        )
                      ) : (
                        <span className="text-ink-muted">
                          Akan dibuat jika disetujui: <code className="font-mono text-[11px]">{t.expectedHeaders.join(', ')}</code>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Explicit Approval Modal for Creating Missing Tabs / Empty Headers */}
      {approveModalOpen && inspection && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B2B57]/30 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-line bg-surface-elevated p-6 shadow-xl backdrop-blur-xl">
            <h3 className="text-lg font-semibold text-ink">Setujui perubahan struktur spreadsheet?</h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Perubahan berikut hanya menambahkan tab yang belum ada atau mengisi baris header 1 yang
              masih kosong di <strong>{inspection.spreadsheetName}</strong>. Data dan tab yang sudah ada
              tidak akan dihapus atau ditimpa.
            </p>
            {inspection.missingTabs.length > 0 && (
              <div className="rounded-xl border border-line bg-canvas p-3 text-xs">
                <div className="font-medium text-ink">Tab baru yang akan dibuat:</div>
                <div className="mt-1 font-mono text-[11px] text-ink-secondary">
                  {inspection.missingTabs.join(', ')}
                </div>
              </div>
            )}
            {inspection.tabs.some((t) => t.exists && t.hasEmptyHeaderRow) && (
              <div className="rounded-xl border border-line bg-canvas p-3 text-xs">
                <div className="font-medium text-ink">Tab yang akan diisi baris header kolomnya:</div>
                <div className="mt-1 font-mono text-[11px] text-ink-secondary">
                  {inspection.tabs
                    .filter((t) => t.exists && t.hasEmptyHeaderRow)
                    .map((t) => t.title)
                    .join(', ')}
                </div>
              </div>
            )}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setApproveModalOpen(false)}
                className="rounded-lg border border-line bg-canvas px-4 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApproveSetupTabs()}
                className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Memproses...' : 'Ya, Buat Tab & Header'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal for Live Self-Test */}
      {selfTestModalOpen && inspection && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B2B57]/30 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-surface-elevated p-6 shadow-xl backdrop-blur-xl">
            <h3 className="text-lg font-semibold text-ink">Jalankan uji tulis langsung?</h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Pengujian ini akan menambahkan 1 baris berlabel <code className="font-mono">[SELF-TEST]</code> ke tab{' '}
              <code className="font-mono">TECHNICAL_PROGRESS</code> di <strong>{inspection.spreadsheetName}</strong>,
              membacanya kembali lewat ID unik, lalu memperbarui ringkasannya untuk memastikan seluruh operasi
              benar-benar terkonfirmasi oleh Google Sheets.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setSelfTestModalOpen(false)}
                className="rounded-lg border border-line bg-canvas px-4 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRunSelfTest()}
                className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Menguji...' : 'Jalankan Uji'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
