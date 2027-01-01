import type {
  ContextRevisionEntry,
  ContextSectionId,
  ExecutionState,
  GroundingMeta,
  ParsedProgressDraft,
  PersonalContextStore,
  ProgressLog,
  ProjectItem,
  PublicSummaryResponse,
  WorkingModeId,
  WorkflowId,
} from '../types/becoming';

export interface ReviewResponse {
  documentMeta: PersonalContextStore['documentMeta'];
  activeMode: WorkingModeId;
  sections: PersonalContextStore['sections'];
  geminiConfigured: boolean;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function fetchSummary(): Promise<PublicSummaryResponse> {
  const res = await fetch('/api/context/summary', { cache: 'no-store' });
  return parseJsonOrThrow<PublicSummaryResponse>(res);
}

export async function fetchReview(): Promise<ReviewResponse> {
  const res = await fetch('/api/context/review', { cache: 'no-store' });
  return parseJsonOrThrow<ReviewResponse>(res);
}

export async function fetchRevisions(): Promise<ContextRevisionEntry[]> {
  const res = await fetch('/api/context/revisions', { cache: 'no-store' });
  const data = await parseJsonOrThrow<{ revisions: ContextRevisionEntry[] }>(res);
  return data.revisions;
}

export async function saveSection<T extends ContextSectionId>(
  sectionId: T,
  data: PersonalContextStore['sections'][T],
  changeNote?: string
): Promise<{
  documentMeta: PersonalContextStore['documentMeta'];
  section: PersonalContextStore['sections'][T];
  revision: ContextRevisionEntry;
}> {
  const res = await fetch(`/api/context/section/${encodeURIComponent(sectionId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data, changeNote }),
  });
  return parseJsonOrThrow(res);
}

export async function updateMode(mode: WorkingModeId): Promise<{
  activeMode: WorkingModeId;
  documentMeta: PersonalContextStore['documentMeta'];
  revision: ContextRevisionEntry;
}> {
  const res = await fetch('/api/context/mode', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  return parseJsonOrThrow(res);
}

export async function resetContextToImport(): Promise<ReviewResponse & { revision: ContextRevisionEntry }> {
  const res = await fetch('/api/context/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: true }),
  });
  return parseJsonOrThrow(res);
}

// --- Execution Hub & Quick Progress Logger API ---

export async function fetchExecution(): Promise<ExecutionState> {
  const res = await fetch('/api/execution', { cache: 'no-store' });
  return parseJsonOrThrow<ExecutionState>(res);
}

export async function apiCreateProject(payload: Partial<ProjectItem>): Promise<ProjectItem> {
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ saved: boolean; project: ProjectItem }>(res);
  return data.project;
}

export async function apiUpdateProject(id: string, payload: Partial<ProjectItem>): Promise<ProjectItem> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ saved: boolean; project: ProjectItem }>(res);
  return data.project;
}

export async function apiDeleteProject(id: string): Promise<void> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function apiParseProgress(rawInput: string): Promise<ParsedProgressDraft> {
  const res = await fetch('/api/progress/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rawInput }),
  });
  const data = await parseJsonOrThrow<{ saved: false; draft: ParsedProgressDraft }>(res);
  return data.draft;
}

export async function apiConfirmProgress(payload: {
  projectId: string | null;
  projectName: string;
  category: string;
  rawInput: string;
  completedActivity: string;
  obstaclesOrRemaining: string;
  nextAction: string;
  summary: string;
  updateProjectNextAction: boolean;
}): Promise<{ saved: true; log: ProgressLog; updatedProject: ProjectItem | null }> {
  const res = await fetch('/api/progress/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function apiDeleteProgress(id: string): Promise<void> {
  const res = await fetch(`/api/progress/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function streamAdvisorReply(params: {
  messages: { role: 'user' | 'assistant'; content: string }[];
  mode: WorkingModeId;
  workflow: WorkflowId;
  signal?: AbortSignal;
  onMeta: (meta: GroundingMeta) => void;
  onDelta: (text: string) => void;
}): Promise<void> {
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: params.messages,
      mode: params.mode,
      workflow: params.workflow,
    }),
    signal: params.signal,
  });

  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({}));
    const msg =
      typeof errPayload?.error === 'string' ? errPayload.error : `Unable to reach Advisor (${res.status}).`;
    throw new Error(msg);
  }

  if (!res.body) {
    throw new Error('Streaming response body was unavailable.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const processEventBlock = (rawBlock: string) => {
    const lines = rawBlock.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
    } catch {
      return;
    }

    if (eventName === 'meta') {
      params.onMeta(parsed as unknown as GroundingMeta);
    } else if (eventName === 'delta' && typeof parsed.text === 'string') {
      params.onDelta(parsed.text);
    } else if (eventName === 'error') {
      throw new Error(typeof parsed.message === 'string' ? parsed.message : 'Streaming error.');
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let separatorIdx = buffer.indexOf('\n\n');
    while (separatorIdx !== -1) {
      const block = buffer.slice(0, separatorIdx).trim();
      buffer = buffer.slice(separatorIdx + 2);
      if (block) processEventBlock(block);
      separatorIdx = buffer.indexOf('\n\n');
    }
  }

  const trailing = buffer.trim();
  if (trailing) processEventBlock(trailing);
}

export function formatShortTimestamp(iso: string | null): string {
  if (!iso) return 'Belum direview';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '—';
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getLocalDateStr(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// --- Google Sheets (BECOMING_DATABASE) Client Helpers ---

import type {
  DailyInsight,
  ProjectCategory,
  ReadingEntry,
  SheetsConnectionMeta,
  SheetsInspectionResult,
  SheetsWorkspaceData,
  WeeklyReview,
} from '../types/becoming';

export class SheetsClientError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'SheetsClientError';
    this.status = status;
    this.code = code;
  }
}

async function sheetsRequest<T>(
  url: string,
  accessToken: string,
  spreadsheetId?: string | null,
  init?: RequestInit
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
  if (spreadsheetId) {
    headers['X-Spreadsheet-Id'] = spreadsheetId;
  }
  const res = await fetch(url, {
    cache: 'no-store',
    ...init,
    headers: {
      ...headers,
      ...((init?.headers as Record<string, string>) ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof data?.error === 'string' ? data.error : `Permintaan ke Google Sheets gagal (${res.status}).`;
    const code = typeof data?.code === 'string' ? data.code : 'sheets_error';
    throw new SheetsClientError(res.status, code, msg);
  }
  return data as T;
}

export async function fetchSheetsConnectionMeta(): Promise<SheetsConnectionMeta> {
  const res = await fetch('/api/sheets/connection', { cache: 'no-store' });
  return parseJsonOrThrow<SheetsConnectionMeta>(res);
}

export async function disconnectSheetsConnection(): Promise<void> {
  const res = await fetch('/api/sheets/connection', { method: 'DELETE' });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function apiInspectSpreadsheet(
  spreadsheetId: string,
  accessToken: string
): Promise<SheetsInspectionResult> {
  return sheetsRequest<SheetsInspectionResult>('/api/sheets/inspect', accessToken, spreadsheetId, {
    method: 'POST',
    body: JSON.stringify({ spreadsheetId }),
  });
}

export async function apiSetupApprovedTabs(
  spreadsheetId: string,
  accessToken: string,
  tabsToCreate: string[],
  initEmptyHeaderTabs: string[]
): Promise<{ ok: boolean; inspection: SheetsInspectionResult }> {
  return sheetsRequest('/api/sheets/setup-tabs', accessToken, spreadsheetId, {
    method: 'POST',
    body: JSON.stringify({
      spreadsheetId,
      confirm: true,
      tabsToCreate,
      initEmptyHeaderTabs,
    }),
  });
}

export async function apiFetchSheetsWorkspace(
  spreadsheetId: string,
  accessToken: string
): Promise<SheetsWorkspaceData> {
  return sheetsRequest<SheetsWorkspaceData>(
    `/api/sheets/workspace?spreadsheetId=${encodeURIComponent(spreadsheetId)}`,
    accessToken,
    spreadsheetId
  );
}

export async function apiSheetsCreateProject(
  spreadsheetId: string,
  accessToken: string,
  payload: Partial<ProjectItem>
): Promise<{ saved: true; project: ProjectItem; reading?: ReadingEntry; updatedRange: string }> {
  return sheetsRequest('/api/sheets/projects', accessToken, spreadsheetId, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiSheetsUpdateProject(
  spreadsheetId: string,
  accessToken: string,
  id: string,
  category: ProjectCategory,
  payload: Partial<ProjectItem>
): Promise<{ saved: true; project: ProjectItem; reading?: ReadingEntry; updatedRange: string }> {
  return sheetsRequest(`/api/sheets/projects/${encodeURIComponent(id)}`, accessToken, spreadsheetId, {
    method: 'PATCH',
    body: JSON.stringify({ ...payload, category }),
  });
}

export async function apiSheetsParseProgress(
  spreadsheetId: string,
  accessToken: string,
  rawInput: string
): Promise<ParsedProgressDraft> {
  const data = await sheetsRequest<{ saved: false; draft: ParsedProgressDraft }>(
    '/api/sheets/progress/parse',
    accessToken,
    spreadsheetId,
    {
      method: 'POST',
      body: JSON.stringify({ rawInput }),
    }
  );
  return data.draft;
}

export async function apiSheetsConfirmProgress(
  spreadsheetId: string,
  accessToken: string,
  payload: {
    projectId: string | null;
    projectName: string;
    category: string;
    rawInput: string;
    completedActivity: string;
    obstaclesOrRemaining: string;
    nextAction: string;
    summary: string;
    updateProjectNextAction: boolean;
  }
): Promise<{ saved: true; log: ProgressLog; updatedProject: ProjectItem | null; updatedRange: string }> {
  return sheetsRequest('/api/sheets/progress/confirm', accessToken, spreadsheetId, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiSheetsCreateReading(
  spreadsheetId: string,
  accessToken: string,
  payload: Partial<ReadingEntry>
): Promise<{ saved: true; reading: ReadingEntry; project: ProjectItem; updatedRange: string }> {
  return sheetsRequest('/api/sheets/reading', accessToken, spreadsheetId, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiSheetsUpdateReading(
  spreadsheetId: string,
  accessToken: string,
  id: string,
  payload: Partial<ReadingEntry>
): Promise<{ saved: true; reading: ReadingEntry; project: ProjectItem; updatedRange: string }> {
  return sheetsRequest(`/api/sheets/reading/${encodeURIComponent(id)}`, accessToken, spreadsheetId, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function apiSuggestInsightMeta(
  content: string
): Promise<{ title: string; category: string; tags: string }> {
  const res = await fetch('/api/insights/suggest-meta', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  });
  return parseJsonOrThrow(res);
}

export async function apiSheetsCreateInsight(
  spreadsheetId: string,
  accessToken: string,
  payload: { title: string; category: string; tags: string; content: string }
): Promise<{ saved: true; insight: DailyInsight; updatedRange: string }> {
  return sheetsRequest('/api/sheets/insights', accessToken, spreadsheetId, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiSheetsUpdateInsight(
  spreadsheetId: string,
  accessToken: string,
  id: string,
  payload: { title: string; category: string; tags: string; content: string }
): Promise<{ saved: true; insight: DailyInsight; updatedRange: string }> {
  return sheetsRequest(`/api/sheets/insights/${encodeURIComponent(id)}`, accessToken, spreadsheetId, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function apiSheetsGenerateWeeklyReview(
  spreadsheetId: string,
  accessToken: string,
  weekStart: string,
  weekEnd: string
): Promise<{
  saved: false;
  logCount: number;
  draft: Omit<WeeklyReview, 'id' | 'createdAt'>;
}> {
  return sheetsRequest('/api/sheets/weekly-review/generate', accessToken, spreadsheetId, {
    method: 'POST',
    body: JSON.stringify({ weekStart, weekEnd }),
  });
}

export async function apiSheetsSaveWeeklyReview(
  spreadsheetId: string,
  accessToken: string,
  payload: Omit<WeeklyReview, 'id' | 'createdAt'>
): Promise<{ saved: true; review: WeeklyReview; updatedRange: string }> {
  return sheetsRequest('/api/sheets/weekly-review/save', accessToken, spreadsheetId, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiSheetsRunSelfTest(
  spreadsheetId: string,
  accessToken: string
): Promise<{
  ok: boolean;
  steps: { name: string; ok: boolean; detail: string }[];
  testRecordId: string | null;
}> {
  return sheetsRequest('/api/sheets/self-test', accessToken, spreadsheetId, {
    method: 'POST',
    body: JSON.stringify({ confirm: true }),
  });
}

