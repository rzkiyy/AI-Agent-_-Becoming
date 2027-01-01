import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  ContextRevisionEntry,
  ContextSectionId,
  PersonalContextStore,
  PublicSummaryResponse,
  SheetsInspectionResult,
  WorkingModeId,
} from '../types/becoming';
import type { ReviewResponse } from '../lib/api';
import { AdvisorView } from './AdvisorView';
import { ProfileReviewView } from './ProfileReviewView';
import { ChangeLogView } from './ChangeLogView';
import { StorageRoadmapView } from './StorageRoadmapView';
import { DataConnectionView } from './DataConnectionView';

export type BecomingAISubTab = 'chat' | 'connections' | 'context' | 'storage' | 'changelog';

interface BecomingAIViewProps {
  initialSubTab?: BecomingAISubTab;
  summary: PublicSummaryResponse;
  reviewData: ReviewResponse | null;
  revisions: ContextRevisionEntry[];
  revisionsLoading: boolean;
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
  onChangeMode: (mode: WorkingModeId) => void;
  onSectionSaved: (
    nextMeta: PersonalContextStore['documentMeta'],
    sectionId: ContextSectionId,
    updatedSection: PersonalContextStore['sections'][ContextSectionId]
  ) => void;
  onResetComplete: () => Promise<void>;
  onOpenChangeLogTab: () => void;
}

export function BecomingAIView({
  initialSubTab = 'chat',
  summary,
  reviewData,
  revisions,
  revisionsLoading,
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
  onChangeMode,
  onSectionSaved,
  onResetComplete,
  onOpenChangeLogTab,
}: BecomingAIViewProps) {
  const [subTab, setSubTab] = useState<BecomingAISubTab>(initialSubTab);
  const [activeSection, setActiveSection] = useState<ContextSectionId>('stable_profile');

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">BECOMING AI</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Chat agent, koneksi Google Sheets, konteks pribadi, dan riwayat perubahan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-line bg-surface p-1 shrink-0">
          {([
            { id: 'chat', label: 'Chat' },
            { id: 'connections', label: 'Data Connection' },
            { id: 'context', label: 'Konteks Profil' },
            { id: 'changelog', label: 'Change Log' },
            { id: 'storage', label: 'Storage' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                if (t.id === 'changelog') onOpenChangeLogTab();
              }}
              className={`whitespace-nowrap shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                subTab === t.id ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {subTab === 'chat' && (
        <AdvisorView
          activeMode={summary.activeMode}
          availableModes={summary.availableModes}
          geminiConfigured={summary.integrationStatus.geminiBackendConfigured}
          onChangeMode={onChangeMode}
        />
      )}

      {subTab === 'connections' && (
        <DataConnectionView
          user={user}
          accessToken={accessToken}
          inspection={inspection}
          savedSpreadsheetId={savedSpreadsheetId}
          savedSpreadsheetName={savedSpreadsheetName}
          isSigningIn={isSigningIn}
          onSignIn={onSignIn}
          onSignOut={onSignOut}
          onAuthExpired={onAuthExpired}
          onSpreadsheetConnected={onSpreadsheetConnected}
          onDisconnectSpreadsheet={onDisconnectSpreadsheet}
        />
      )}

      {subTab === 'context' && reviewData && (
        <ProfileReviewView
          reviewData={reviewData}
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          onSaved={onSectionSaved}
        />
      )}

      {subTab === 'changelog' && (
        <ChangeLogView revisions={revisions} loading={revisionsLoading} />
      )}

      {subTab === 'storage' && (
        <StorageRoadmapView summary={summary} onResetComplete={onResetComplete} />
      )}
    </div>
  );
}
