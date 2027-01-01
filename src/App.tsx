import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  BookOpen,
  Calendar,
  FolderKanban,
  LayoutDashboard,
  Loader2,
  Menu,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ContextRevisionEntry,
  ContextSectionId,
  DailyInsight,
  ExecutionState,
  PersonalContextStore,
  ProgressLog,
  ProjectItem,
  PublicSummaryResponse,
  ReadingEntry,
  SheetsInspectionResult,
  WeeklyReview,
  WorkingModeId,
} from './types/becoming';
import {
  apiFetchSheetsWorkspace,
  apiInspectSpreadsheet,
  disconnectSheetsConnection,
  fetchExecution,
  fetchReview,
  fetchRevisions,
  fetchSheetsConnectionMeta,
  fetchSummary,
  SheetsClientError,
  updateMode,
  type ReviewResponse,
} from './lib/api';
import { clearCachedToken, googleSignIn, initAuth, logout } from './lib/googleAuth';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { DashboardView } from './components/DashboardView';
import { CalendarPlaceholderView } from './components/CalendarPlaceholderView';
import { ProjectsHubView } from './components/ProjectsHubView';
import { ProgressView } from './components/ProgressView';
import { ReadingInsightsView } from './components/ReadingInsightsView';
import { BecomingAIView, type BecomingAISubTab } from './components/BecomingAIView';

type AppTab = 'dashboard' | 'calendar' | 'projects' | 'progress' | 'reading' | 'ai';

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'progress', label: 'Progress', icon: Activity },
  { id: 'reading', label: 'Reading & Insights', icon: BookOpen },
  { id: 'ai', label: 'BECOMING AI', icon: Sparkles },
];

export default function App() {
  const [tab, setTab] = useState<AppTab>('dashboard');
  const [aiSubTab, setAiSubTab] = useState<BecomingAISubTab>('chat');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [createProjectNonce, setCreateProjectNonce] = useState<number | null>(null);

  // Google Workspace Auth state (in-memory token only)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Google Sheets state
  const [savedSpreadsheetId, setSavedSpreadsheetId] = useState<string | null>(null);
  const [savedSpreadsheetName, setSavedSpreadsheetName] = useState<string | null>(null);
  const [inspection, setInspection] = useState<SheetsInspectionResult | null>(null);
  const [sheetsLoading, setSheetsLoading] = useState(false);

  // Core data state
  const [summary, setSummary] = useState<PublicSummaryResponse | null>(null);
  const [reviewData, setReviewData] = useState<ReviewResponse | null>(null);
  const [revisions, setRevisions] = useState<ContextRevisionEntry[]>([]);
  const [execution, setExecution] = useState<ExecutionState>({
    projects: [],
    progressLogs: [],
    storageMode: 'local_json',
  });
  const [readings, setReadings] = useState<ReadingEntry[]>([]);
  const [insights, setInsights] = useState<DailyInsight[]>([]);
  const [weeklyReviews, setWeeklyReviews] = useState<WeeklyReview[]>([]);

  const [loading, setLoading] = useState(true);
  const [revisionsLoading, setRevisionsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setSummary(await fetchSummary());
  }, []);

  const loadRevisions = useCallback(async () => {
    setRevisionsLoading(true);
    try {
      setRevisions(await fetchRevisions());
    } finally {
      setRevisionsLoading(false);
    }
  }, []);

  const syncFromSheets = useCallback(
    async (sheetId: string, token: string) => {
      setSheetsLoading(true);
      setError(null);
      try {
        const [insp, ws] = await Promise.all([
          apiInspectSpreadsheet(sheetId, token),
          apiFetchSheetsWorkspace(sheetId, token),
        ]);
        setInspection(insp);
        setSavedSpreadsheetId(insp.spreadsheetId);
        setSavedSpreadsheetName(insp.spreadsheetName);
        setExecution({
          projects: ws.projects,
          progressLogs: ws.progressLogs,
          storageMode: 'google_sheets',
        });
        setReadings(ws.readings);
        setInsights(ws.insights);
        setWeeklyReviews(ws.weeklyReviews);
      } catch (err) {
        if (err instanceof SheetsClientError && err.status === 401) {
          clearCachedToken();
          setAccessToken(null);
          setNeedsAuth(true);
          setAuthNotice('Sesi Google telah berakhir. Silakan masuk kembali.');
        } else {
          setError(err instanceof Error ? err.message : 'Gagal memuat data dari Google Sheets.');
        }
      } finally {
        setSheetsLoading(false);
      }
    },
    []
  );

  // Check Firebase auth listener on mount (no fake auto-login)
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setAccessToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  // Load app metadata & saved non-sensitive spreadsheet metadata
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const [s, r, ex, revs, conn] = await Promise.all([
          fetchSummary(),
          fetchReview(),
          fetchExecution(),
          fetchRevisions(),
          fetchSheetsConnectionMeta(),
        ]);
        if (active) {
          setSummary(s);
          setReviewData(r);
          setExecution(ex);
          setRevisions(revs);
          setSavedSpreadsheetId(conn.spreadsheetId);
          setSavedSpreadsheetName(conn.spreadsheetName);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Gagal memuat aplikasi.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Automatically fetch live Google Sheets rows once both token & spreadsheetId are present
  useEffect(() => {
    if (accessToken && savedSpreadsheetId && !inspection) {
      void syncFromSheets(savedSpreadsheetId, accessToken);
    }
  }, [accessToken, savedSpreadsheetId, inspection, syncFromSheets]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    setError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
      if (savedSpreadsheetId) {
        await syncFromSheets(savedSpreadsheetId, result.accessToken);
      } else {
        setAiSubTab('connections');
        setTab('ai');
      }
    } catch (err) {
      setAuthNotice(
        err instanceof Error
          ? err.message
          : 'Login dibatalkan atau pop-up diblokir. Izinkan pop-up lalu coba lagi.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setInspection(null);
    setNeedsAuth(true);
    setAuthNotice(null);
  };

  const handleAuthExpired = useCallback(() => {
    clearCachedToken();
    setAccessToken(null);
    setNeedsAuth(true);
    setAuthNotice('Sesi Google telah berakhir. Silakan masuk kembali untuk melanjutkan.');
  }, []);

  const handleSpreadsheetConnected = async (nextInspection: SheetsInspectionResult) => {
    setInspection(nextInspection);
    setSavedSpreadsheetId(nextInspection.spreadsheetId);
    setSavedSpreadsheetName(nextInspection.spreadsheetName);
    if (accessToken) {
      const ws = await apiFetchSheetsWorkspace(nextInspection.spreadsheetId, accessToken);
      setExecution({
        projects: ws.projects,
        progressLogs: ws.progressLogs,
        storageMode: 'google_sheets',
      });
      setReadings(ws.readings);
      setInsights(ws.insights);
      setWeeklyReviews(ws.weeklyReviews);
    }
  };

  const handleDisconnectSpreadsheet = async () => {
    await disconnectSheetsConnection();
    setSavedSpreadsheetId(null);
    setSavedSpreadsheetName(null);
    setInspection(null);
    setReadings([]);
    setInsights([]);
    setWeeklyReviews([]);
    const localEx = await fetchExecution();
    setExecution(localEx);
  };

  const handleChangeMode = async (mode: WorkingModeId) => {
    setError(null);
    try {
      const res = await updateMode(mode);
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              activeMode: res.activeMode,
              revisionNumber: res.documentMeta.revisionNumber,
              lastModifiedAt: res.documentMeta.lastModifiedAt,
            }
          : prev
      );
      setReviewData((prev) =>
        prev ? { ...prev, activeMode: res.activeMode, documentMeta: res.documentMeta } : prev
      );
      setRevisions((prev) => [res.revision, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengganti working mode.');
    }
  };

  const handleSectionSaved = (
    nextMeta: PersonalContextStore['documentMeta'],
    sectionId: ContextSectionId,
    updatedSection: PersonalContextStore['sections'][ContextSectionId]
  ) => {
    setReviewData((prev) =>
      prev
        ? {
            ...prev,
            documentMeta: nextMeta,
            sections: {
              ...prev.sections,
              [sectionId]: updatedSection,
            },
          }
        : prev
    );
    void loadSummary();
    void loadRevisions();
  };

  const handleResetComplete = async () => {
    const [s, r, revs] = await Promise.all([fetchSummary(), fetchReview(), fetchRevisions()]);
    setSummary(s);
    setReviewData(r);
    setRevisions(revs);
  };

  const handleProgressSaved = (log: ProgressLog, updatedProject: ProjectItem | null) => {
    setExecution((prev) => ({
      ...prev,
      progressLogs: [log, ...prev.progressLogs],
      projects: updatedProject
        ? prev.projects.map((p) => (p.id === updatedProject.id ? updatedProject : p))
        : prev.projects,
    }));
  };

  const handleProgressDeleted = (id: string) => {
    setExecution((prev) => ({
      ...prev,
      progressLogs: prev.progressLogs.filter((l) => l.id !== id),
    }));
  };

  const handleProjectCreated = (project: ProjectItem) => {
    setExecution((prev) => ({ ...prev, projects: [project, ...prev.projects] }));
  };

  const handleProjectUpdated = (project: ProjectItem) => {
    setExecution((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === project.id ? project : p)),
    }));
  };

  const handleProjectDeleted = (id: string) => {
    setExecution((prev) => ({
      ...prev,
      projects: prev.projects.filter((p) => p.id !== id),
    }));
  };

  const handleReadingSaved = (entry: ReadingEntry, isNew: boolean) => {
    setReadings((prev) =>
      isNew ? [entry, ...prev] : prev.map((r) => (r.id === entry.id ? entry : r))
    );
    // Keep reading mirror inside projects synchronized
    const mirror: ProjectItem = {
      id: entry.id,
      name: entry.title,
      category: 'reading',
      description: entry.notes,
      goal: entry.goal,
      priority: 'medium',
      status: entry.status,
      deadline: '',
      estimatedDuration: '',
      nextAction: '',
      courseReferences: '',
      assignments: [],
      groupMembersRoles: '',
      authorOrSource: entry.author,
      readingProgress: entry.currentProgress,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    };
    setExecution((prev) => ({
      ...prev,
      projects: isNew
        ? [mirror, ...prev.projects]
        : prev.projects.map((p) => (p.id === mirror.id ? mirror : p)),
    }));
  };

  const handleInsightSaved = (entry: DailyInsight, isNew: boolean) => {
    setInsights((prev) =>
      isNew ? [entry, ...prev] : prev.map((i) => (i.id === entry.id ? entry : i))
    );
  };

  const handleWeeklyReviewSaved = (review: WeeklyReview) => {
    setWeeklyReviews((prev) => [review, ...prev]);
  };

  const navigate = (nextTab: AppTab) => {
    setTab(nextTab);
    setMobileMenuOpen(false);
  };

  const openDataConnection = () => {
    setAiSubTab('connections');
    navigate('ai');
  };

  const activeSpreadsheetId = inspection?.spreadsheetId || null;
  const activeNavLabel = NAV_ITEMS.find((n) => n.id === tab)?.label ?? 'Dashboard';

  // Auth Checking Screen
  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-ink">
        <div className="glass-hero-surface flex items-center gap-3 rounded-3xl px-6 py-4 text-sm font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-[#3647A8]" aria-hidden="true" />
          <span>Memeriksa sesi Google...</span>
        </div>
      </div>
    );
  }

  // Signed-Out Connect Screen (no fake/seeded Workspace data)
  if (needsAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-ink">
        <div className="glass-hero-surface w-full max-w-md space-y-6 rounded-3xl p-8 text-center">
          <div className="space-y-2">
            <div
              className="text-xs font-bold tracking-[0.14em] text-[#3647A8]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              BECOMING
            </div>
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-ink">
              Hubungkan BECOMING_DATABASE
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Masuk dengan akun Google Anda untuk memilih spreadsheet <strong>BECOMING_DATABASE</strong> melalui Google Picker serta membaca dan mencatat progres secara aman di Google Sheets.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-white/50 p-4 text-left text-xs leading-relaxed text-ink-secondary space-y-1">
            <div className="font-semibold text-ink">Akses yang diminta (dengan izin Anda):</div>
            <div>• Google Sheets — baca, tambah, dan perbarui baris pada spreadsheet pilihan Anda.</div>
            <div>• Google Drive Picker — memilih file spreadsheet secara langsung tanpa akses publik.</div>
          </div>

          <div className="flex flex-col items-center gap-3 pt-1">
            <GoogleSignInButton
              onClick={() => void handleSignIn()}
              disabled={isSigningIn}
              label={isSigningIn ? 'Menghubungkan...' : 'Sign in with Google'}
            />
            {authNotice && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {authNotice}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen text-ink">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#1B2B57]/25 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Minimalist 6-Item Frosted Sidebar */}
      <aside
        className={`glass-sidebar fixed inset-y-0 left-0 z-40 flex w-[238px] flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-line px-5">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="whitespace-nowrap text-[15px] font-bold tracking-[0.06em] text-ink cursor-pointer"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            BECOMING
          </button>
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-subtle lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Navigasi utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'ai') setAiSubTab('chat');
                  navigate(item.id);
                }}
                className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? 'btn-glass-white'
                    : 'text-ink-secondary hover:bg-white/45 hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-line px-5 py-4 text-[11px] leading-relaxed text-ink-muted">
          <div className="font-medium text-ink-secondary truncate">
            {inspection ? inspection.spreadsheetName : 'Google Sheets belum dipilih'}
          </div>
          <button
            type="button"
            onClick={openDataConnection}
            className="mt-1 font-semibold text-[#3647A8] hover:underline cursor-pointer"
          >
            Data Connection
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass-topbar sticky top-0 z-20 flex h-16 items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Buka menu"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-xl p-2 text-ink-secondary hover:bg-white/50 lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="truncate text-sm text-ink-muted">
              <span>BECOMING</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="font-semibold text-ink">{activeNavLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (tab === 'ai') {
                navigate('dashboard');
              } else {
                openDataConnection();
              }
            }}
            className="btn-glass-white whitespace-nowrap shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-all cursor-pointer"
          >
            {tab === 'ai' ? 'Dashboard' : inspection ? 'Sheets Connected' : 'Connect Google Sheets'}
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1040px] flex-1 px-4 py-7 sm:px-8 sm:py-9">
          {error && (
            <div
              role="alert"
              className="mb-6 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-sm text-red-800 backdrop-blur-md"
            >
              {error}
            </div>
          )}

          {loading || sheetsLoading || !summary ? (
            <div className="space-y-5">
              <div className="h-8 w-56 rounded bg-surface-subtle" />
              <div className="h-28 rounded-2xl border border-line bg-surface" />
              <div className="h-48 rounded-2xl border border-line bg-surface" />
            </div>
          ) : (
            <>
              {tab === 'dashboard' && (
                <DashboardView
                  execution={execution}
                  geminiConfigured={summary.integrationStatus.geminiBackendConfigured}
                  spreadsheetId={activeSpreadsheetId}
                  spreadsheetName={inspection?.spreadsheetName ?? null}
                  accessToken={accessToken}
                  onAuthExpired={handleAuthExpired}
                  onOpenDataConnection={openDataConnection}
                  onProgressSaved={handleProgressSaved}
                  onOpenCalendar={() => navigate('calendar')}
                  onOpenProjects={() => navigate('projects')}
                  onOpenProgress={() => navigate('progress')}
                  onOpenNewProject={() => {
                    setCreateProjectNonce(Date.now());
                    navigate('projects');
                  }}
                />
              )}

              {tab === 'calendar' && (
                <CalendarPlaceholderView projects={execution.projects} />
              )}

              {tab === 'projects' && (
                <ProjectsHubView
                  projects={execution.projects}
                  progressLogs={execution.progressLogs}
                  spreadsheetId={activeSpreadsheetId}
                  accessToken={accessToken}
                  onAuthExpired={handleAuthExpired}
                  openCreateNonce={createProjectNonce}
                  onProjectCreated={handleProjectCreated}
                  onProjectUpdated={handleProjectUpdated}
                  onProjectDeleted={handleProjectDeleted}
                />
              )}

              {tab === 'progress' && (
                <ProgressView
                  projects={execution.projects}
                  progressLogs={execution.progressLogs}
                  weeklyReviews={weeklyReviews}
                  geminiConfigured={summary.integrationStatus.geminiBackendConfigured}
                  spreadsheetId={activeSpreadsheetId}
                  accessToken={accessToken}
                  missingWeeklyTab={inspection ? inspection.missingTabs.includes('WEEKLY_REVIEW') : false}
                  onAuthExpired={handleAuthExpired}
                  onOpenDataConnection={openDataConnection}
                  onProgressSaved={handleProgressSaved}
                  onProgressDeleted={handleProgressDeleted}
                  onWeeklyReviewSaved={handleWeeklyReviewSaved}
                />
              )}

              {tab === 'reading' && (
                <ReadingInsightsView
                  spreadsheetId={activeSpreadsheetId}
                  accessToken={accessToken}
                  geminiConfigured={summary.integrationStatus.geminiBackendConfigured}
                  readings={readings}
                  insights={insights}
                  missingReadingTab={inspection ? inspection.missingTabs.includes('READING_PROGRESS') : false}
                  missingInsightsTab={inspection ? inspection.missingTabs.includes('DAILY_INSIGHTS') : false}
                  onOpenDataConnection={openDataConnection}
                  onAuthExpired={handleAuthExpired}
                  onReadingSaved={handleReadingSaved}
                  onInsightSaved={handleInsightSaved}
                />
              )}

              {tab === 'ai' && (
                <BecomingAIView
                  initialSubTab={aiSubTab}
                  summary={summary}
                  reviewData={reviewData}
                  revisions={revisions}
                  revisionsLoading={revisionsLoading}
                  user={user}
                  accessToken={accessToken}
                  inspection={inspection}
                  savedSpreadsheetId={savedSpreadsheetId}
                  savedSpreadsheetName={savedSpreadsheetName}
                  isSigningIn={isSigningIn}
                  onSignIn={() => void handleSignIn()}
                  onSignOut={() => void handleSignOut()}
                  onAuthExpired={handleAuthExpired}
                  onSpreadsheetConnected={handleSpreadsheetConnected}
                  onDisconnectSpreadsheet={handleDisconnectSpreadsheet}
                  onChangeMode={(m) => void handleChangeMode(m)}
                  onSectionSaved={handleSectionSaved}
                  onResetComplete={handleResetComplete}
                  onOpenChangeLogTab={() => void loadRevisions()}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
