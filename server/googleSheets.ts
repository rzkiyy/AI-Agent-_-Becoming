import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  REQUIRED_SHEET_TABS,
  type CourseAssignment,
  type DailyInsight,
  type ProgressLog,
  type ProjectCategory,
  type ProjectItem,
  type ProjectPriority,
  type ProjectStatus,
  type ReadingEntry,
  type ReadingType,
  type RequiredSheetTab,
  type SheetsConnectionMeta,
  type SheetsInspectionResult,
  type SheetsWorkspaceData,
  type SheetTabStatus,
  type WeeklyReview,
} from '../src/types/becoming';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const CONNECTION_FILE = path.join(DATA_DIR, 'sheets_connection.json');

export const TAB_HEADERS: Record<RequiredSheetTab, string[]> = {
  PERSONAL_PROFILE: ['id', 'section', 'key', 'value', 'status', 'updated_at'],
  ACADEMIC_TRACKER: [
    'id',
    'name',
    'description',
    'goal',
    'priority',
    'status',
    'deadline',
    'estimated_duration',
    'next_action',
    'course_references',
    'assignments_json',
    'created_at',
    'updated_at',
  ],
  TECHNICAL_PROGRESS: [
    'id',
    'project_id',
    'project_name',
    'category',
    'raw_input',
    'completed_activity',
    'obstacles_or_remaining',
    'next_action',
    'summary',
    'created_at',
    'confirmed_at',
  ],
  PROJECT_TRACKER: [
    'id',
    'category',
    'name',
    'description',
    'goal',
    'priority',
    'status',
    'deadline',
    'estimated_duration',
    'next_action',
    'group_members_roles',
    'created_at',
    'updated_at',
  ],
  FINANCIAL_TRACKER: [
    'id',
    'date',
    'type',
    'category',
    'description',
    'amount',
    'notes',
    'created_at',
    'updated_at',
  ],
  WEEKLY_REVIEW: [
    'id',
    'week_start',
    'week_end',
    'activities_completed',
    'academic_progress',
    'individual_progress',
    'group_progress',
    'technical_development',
    'unfinished_tasks',
    'obstacles',
    'next_week_priorities',
    'created_at',
  ],
  READING_PROGRESS: [
    'id',
    'title',
    'author',
    'type',
    'current_progress',
    'last_reading_date',
    'status',
    'notes',
    'key_takeaways',
    'goal',
    'created_at',
    'updated_at',
  ],
  DAILY_INSIGHTS: [
    'id',
    'title',
    'category',
    'tags',
    'content',
    'created_at',
    'updated_at',
  ],
};

export class SheetsApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
    this.code = code;
  }
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  ensureDataDir();
  const tempPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

/**
 * Stores ONLY non-sensitive spreadsheet metadata (ID & title).
 * Never persists OAuth access tokens on disk.
 */
export function loadSheetsConnectionMeta(): SheetsConnectionMeta {
  ensureDataDir();
  if (!fs.existsSync(CONNECTION_FILE)) {
    return {
      connected: false,
      spreadsheetId: null,
      spreadsheetName: null,
      connectedAt: null,
      lastVerifiedAt: null,
    };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(CONNECTION_FILE, 'utf8')) as Partial<SheetsConnectionMeta>;
    const hasId = typeof raw.spreadsheetId === 'string' && raw.spreadsheetId.trim().length > 0;
    return {
      connected: hasId,
      spreadsheetId: hasId ? raw.spreadsheetId!.trim() : null,
      spreadsheetName: typeof raw.spreadsheetName === 'string' ? raw.spreadsheetName : null,
      connectedAt: typeof raw.connectedAt === 'string' ? raw.connectedAt : null,
      lastVerifiedAt: typeof raw.lastVerifiedAt === 'string' ? raw.lastVerifiedAt : null,
    };
  } catch {
    return {
      connected: false,
      spreadsheetId: null,
      spreadsheetName: null,
      connectedAt: null,
      lastVerifiedAt: null,
    };
  }
}

export function saveSheetsConnectionMeta(spreadsheetId: string, spreadsheetName: string): SheetsConnectionMeta {
  const existing = loadSheetsConnectionMeta();
  const now = new Date().toISOString();
  const meta: SheetsConnectionMeta = {
    connected: true,
    spreadsheetId,
    spreadsheetName,
    connectedAt: existing.spreadsheetId === spreadsheetId && existing.connectedAt ? existing.connectedAt : now,
    lastVerifiedAt: now,
  };
  writeJsonAtomic(CONNECTION_FILE, meta);
  return meta;
}

export function clearSheetsConnectionMeta(): void {
  if (fs.existsSync(CONNECTION_FILE)) {
    fs.unlinkSync(CONNECTION_FILE);
  }
}

export function validateSpreadsheetId(id: unknown): string {
  const cleaned = typeof id === 'string' ? id.trim() : '';
  if (!cleaned || !/^[a-zA-Z0-9_-]{15,120}$/.test(cleaned)) {
    throw new SheetsApiError(400, 'invalid_spreadsheet_id', 'Spreadsheet ID tidak valid.');
  }
  return cleaned;
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '_');
}

function colIndexToLetter(colIdxZeroBased: number): string {
  let n = colIdxZeroBased + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result || 'A';
}

function escapeSheetTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

async function sheetsFetch<T>(url: string, bearerToken: string, init?: RequestInit): Promise<T> {
  if (!bearerToken || !bearerToken.startsWith('Bearer ')) {
    throw new SheetsApiError(401, 'missing_token', 'Silakan masuk dengan Google terlebih dahulu.');
  }
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        Authorization: bearerToken,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new SheetsApiError(
      502,
      'network_error',
      'Koneksi ke Google Sheets terputus. Perubahan belum tersimpan.'
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiMsg =
      typeof (data as { error?: { message?: string } })?.error?.message === 'string'
        ? (data as { error: { message: string } }).error.message
        : '';
    if (res.status === 401) {
      throw new SheetsApiError(
        401,
        'auth_expired',
        'Sesi Google telah berakhir atau tidak valid. Silakan hubungkan ulang akun Google Anda.'
      );
    }
    if (res.status === 403) {
      throw new SheetsApiError(
        403,
        'forbidden',
        apiMsg || 'Tidak memiliki izin akses ke spreadsheet ini. Pilih file melalui Google Picker.'
      );
    }
    if (res.status === 404) {
      throw new SheetsApiError(
        404,
        'not_found',
        'Spreadsheet atau tab tidak ditemukan di Google Sheets.'
      );
    }
    throw new SheetsApiError(
      res.status >= 400 && res.status < 600 ? res.status : 502,
      'sheets_error',
      apiMsg || `Google Sheets API mengembalikan error (${res.status}).`
    );
  }
  return data as T;
}

interface SpreadsheetMetadataResponse {
  properties?: { title?: string };
  sheets?: { properties?: { sheetId?: number; title?: string } }[];
}

interface ValuesBatchGetResponse {
  valueRanges?: { range?: string; values?: string[][] }[];
}

interface ValuesGetResponse {
  range?: string;
  values?: string[][];
}

export async function inspectSpreadsheet(
  spreadsheetId: string,
  bearerToken: string
): Promise<SheetsInspectionResult> {
  const validId = validateSpreadsheetId(spreadsheetId);
  const metaUrl = `${SHEETS_API_BASE}/${encodeURIComponent(
    validId
  )}?fields=properties.title,sheets.properties(sheetId,title)`;
  const meta = await sheetsFetch<SpreadsheetMetadataResponse>(metaUrl, bearerToken);

  const spreadsheetName = meta.properties?.title?.trim() || 'Untitled Spreadsheet';
  const existingSheets = new Map<string, number>();
  for (const s of meta.sheets ?? []) {
    if (s.properties?.title) {
      existingSheets.set(s.properties.title, s.properties.sheetId ?? 0);
    }
  }

  const presentTabs: RequiredSheetTab[] = [];
  const missingTabs: RequiredSheetTab[] = [];

  for (const tab of REQUIRED_SHEET_TABS) {
    if (existingSheets.has(tab)) {
      presentTabs.push(tab);
    } else {
      missingTabs.push(tab);
    }
  }

  // Batch-read row 1 of all existing required tabs to inspect headers non-destructively.
  const headersByTab = new Map<RequiredSheetTab, string[]>();
  if (presentTabs.length > 0) {
    const query = presentTabs
      .map((t) => `ranges=${encodeURIComponent(`${escapeSheetTitle(t)}!1:1`)}`)
      .join('&');
    const headerRes = await sheetsFetch<ValuesBatchGetResponse>(
      `${SHEETS_API_BASE}/${encodeURIComponent(validId)}/values:batchGet?${query}`,
      bearerToken
    );
    presentTabs.forEach((tab, idx) => {
      const row = headerRes.valueRanges?.[idx]?.values?.[0] ?? [];
      headersByTab.set(
        tab,
        row.map((cell) => String(cell ?? '').trim()).filter((cell) => cell.length > 0)
      );
    });
  }

  const tabs: SheetTabStatus[] = REQUIRED_SHEET_TABS.map((tab) => {
    const exists = existingSheets.has(tab);
    const expectedHeaders = TAB_HEADERS[tab];
    const actualHeaders = exists ? headersByTab.get(tab) ?? [] : [];
    const normalizedActual = new Set(actualHeaders.map(normalizeHeader));
    const missingHeaders = exists
      ? expectedHeaders.filter((h) => !normalizedActual.has(normalizeHeader(h)))
      : expectedHeaders;
    return {
      title: tab,
      exists,
      sheetId: exists ? existingSheets.get(tab) ?? null : null,
      expectedHeaders,
      actualHeaders,
      hasEmptyHeaderRow: exists && actualHeaders.length === 0,
      missingHeaders,
    };
  });

  saveSheetsConnectionMeta(validId, spreadsheetName);

  return {
    spreadsheetId: validId,
    spreadsheetName,
    allTabsPresent: missingTabs.length === 0,
    presentTabs,
    missingTabs,
    tabs,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Creates ONLY explicitly approved missing tabs and writes headers ONLY to newly created
 * or completely empty Row 1 headers. Never clears or overwrites existing data.
 */
export async function setupApprovedTabs(
  spreadsheetId: string,
  bearerToken: string,
  tabsToCreate: string[],
  initEmptyHeaderTabs: string[]
): Promise<SheetsInspectionResult> {
  const validId = validateSpreadsheetId(spreadsheetId);
  const current = await inspectSpreadsheet(validId, bearerToken);

  const validMissingSet = new Set(current.missingTabs);
  const safeCreate = tabsToCreate.filter((t): t is RequiredSheetTab =>
    validMissingSet.has(t as RequiredSheetTab)
  );

  if (safeCreate.length > 0) {
    await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(validId)}:batchUpdate`, bearerToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: safeCreate.map((title) => ({
          addSheet: {
            properties: {
              title,
            },
          },
        })),
      }),
    });
  }

  const emptyHeaderSet = new Set(
    current.tabs.filter((t) => t.exists && t.hasEmptyHeaderRow).map((t) => t.title)
  );
  const safeHeaderTargets = Array.from(
    new Set<RequiredSheetTab>([
      ...safeCreate,
      ...initEmptyHeaderTabs.filter((t): t is RequiredSheetTab =>
        emptyHeaderSet.has(t as RequiredSheetTab)
      ),
    ])
  );

  if (safeHeaderTargets.length > 0) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(validId)}/values:batchUpdate`,
      bearerToken,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: safeHeaderTargets.map((tab) => ({
            range: `${escapeSheetTitle(tab)}!A1`,
            values: [TAB_HEADERS[tab]],
          })),
        }),
      }
    );
  }

  return inspectSpreadsheet(validId, bearerToken);
}

interface ParsedSheetTable {
  headers: string[];
  rows: { rowNumber: number; record: Record<string, string> }[];
}

function parseTableValues(values: string[][] | undefined): ParsedSheetTable {
  if (!values || values.length === 0) {
    return { headers: [], rows: [] };
  }
  const rawHeaders = values[0].map((c) => normalizeHeader(String(c ?? '')));
  const rows: { rowNumber: number; record: Record<string, string> }[] = [];
  for (let i = 1; i < values.length; i += 1) {
    const rawRow = values[i] ?? [];
    const hasAnyValue = rawRow.some((cell) => String(cell ?? '').trim().length > 0);
    if (!hasAnyValue) continue;
    const record: Record<string, string> = {};
    rawHeaders.forEach((header, colIdx) => {
      if (header) {
        record[header] = String(rawRow[colIdx] ?? '');
      }
    });
    rows.push({ rowNumber: i + 1, record });
  }
  return { headers: rawHeaders, rows };
}

export async function readTabTable(
  spreadsheetId: string,
  tab: RequiredSheetTab,
  bearerToken: string
): Promise<ParsedSheetTable> {
  const validId = validateSpreadsheetId(spreadsheetId);
  const res = await sheetsFetch<ValuesGetResponse>(
    `${SHEETS_API_BASE}/${encodeURIComponent(validId)}/values/${encodeURIComponent(
      escapeSheetTitle(tab)
    )}`,
    bearerToken
  );
  return parseTableValues(res.values);
}

export async function appendTabRecord(
  spreadsheetId: string,
  tab: RequiredSheetTab,
  data: Record<string, string>,
  bearerToken: string
): Promise<{ record: Record<string, string>; updatedRange: string }> {
  const validId = validateSpreadsheetId(spreadsheetId);
  const table = await readTabTable(validId, tab, bearerToken);
  const headers = table.headers.filter((h) => h.length > 0);
  if (headers.length === 0) {
    throw new SheetsApiError(
      400,
      'missing_headers',
      `Tab ${tab} belum memiliki baris header kolom. Silakan setujui inisialisasi header di Data Connection.`
    );
  }

  const rowValues = headers.map((col) => data[col] ?? '');
  const range = `${escapeSheetTitle(tab)}!A1`;
  const appendRes = await sheetsFetch<{ updates?: { updatedRange?: string; updatedRows?: number } }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(validId)}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    bearerToken,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [rowValues],
      }),
    }
  );

  if (!appendRes.updates?.updatedRange) {
    throw new SheetsApiError(
      502,
      'append_unconfirmed',
      'Google Sheets tidak mengonfirmasi penambahan baris.'
    );
  }

  const stored: Record<string, string> = {};
  headers.forEach((h, i) => {
    stored[h] = rowValues[i];
  });
  return { record: stored, updatedRange: appendRes.updates.updatedRange };
}

export async function updateTabRecordById(
  spreadsheetId: string,
  tab: RequiredSheetTab,
  id: string,
  patch: Record<string, string>,
  bearerToken: string
): Promise<{ record: Record<string, string>; updatedRange: string }> {
  const validId = validateSpreadsheetId(spreadsheetId);
  const targetId = id.trim();
  if (!targetId) {
    throw new SheetsApiError(400, 'missing_id', 'ID record wajib diisi untuk memperbarui baris.');
  }

  const table = await readTabTable(validId, tab, bearerToken);
  const headers = table.headers.filter((h) => h.length > 0);
  if (headers.length === 0) {
    throw new SheetsApiError(
      400,
      'missing_headers',
      `Tab ${tab} belum memiliki baris header kolom.`
    );
  }

  const match = table.rows.find((r) => (r.record.id ?? '').trim() === targetId);
  if (!match) {
    throw new SheetsApiError(
      404,
      'record_not_found',
      `Record dengan ID "${targetId}" tidak ditemukan di tab ${tab}. Tidak ada baris yang ditimpa.`
    );
  }

  const merged: Record<string, string> = { ...match.record };
  Object.entries(patch).forEach(([k, v]) => {
    const key = normalizeHeader(k);
    if (key !== 'id') {
      merged[key] = v;
    }
  });
  merged.id = targetId;

  const endCol = colIndexToLetter(headers.length - 1);
  const targetRange = `${escapeSheetTitle(tab)}!A${match.rowNumber}:${endCol}${match.rowNumber}`;
  const values = headers.map((col) => merged[col] ?? '');

  const updateRes = await sheetsFetch<{ updatedRange?: string; updatedCells?: number }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(validId)}/values/${encodeURIComponent(
      targetRange
    )}?valueInputOption=RAW`,
    bearerToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: targetRange,
        values: [values],
      }),
    }
  );

  if (!updateRes.updatedCells || updateRes.updatedCells < 1) {
    throw new SheetsApiError(
      502,
      'update_unconfirmed',
      'Google Sheets tidak mengonfirmasi pembaruan baris.'
    );
  }

  return {
    record: merged,
    updatedRange: updateRes.updatedRange || targetRange,
  };
}

// --- Mappers between Sheets rows & app domain models ---

function safePriority(v: string): ProjectPriority {
  return v === 'high' || v === 'low' ? v : 'medium';
}

function safeStatus(v: string): ProjectStatus {
  if (v === 'planned' || v === 'on_hold' || v === 'completed') return v;
  return 'active';
}

function safeReadingType(v: string): ReadingType {
  if (v === 'article' || v === 'research_paper' || v === 'other') return v;
  return 'book';
}

function safeProjectCategory(v: string): ProjectCategory {
  if (v === 'course' || v === 'group' || v === 'reading') return v;
  return 'individual';
}

function parseAssignmentsJson(raw: string): CourseAssignment[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((a): a is Record<string, unknown> => typeof a === 'object' && a !== null)
      .map((a) => ({
        id: typeof a.id === 'string' && a.id ? a.id : crypto.randomUUID(),
        title: typeof a.title === 'string' ? a.title : 'Assignment',
        deadline: typeof a.deadline === 'string' ? a.deadline : '',
        status:
          a.status === 'submitted' || a.status === 'completed' ? a.status : 'open',
      }));
  } catch {
    return [];
  }
}

function rowToCourseProject(r: Record<string, string>): ProjectItem {
  return {
    id: r.id || '',
    name: r.name || 'Untitled Course',
    category: 'course',
    description: r.description || '',
    goal: r.goal || '',
    priority: safePriority(r.priority || ''),
    status: safeStatus(r.status || ''),
    deadline: r.deadline || '',
    estimatedDuration: r.estimated_duration || '',
    nextAction: r.next_action || '',
    courseReferences: r.course_references || '',
    assignments: parseAssignmentsJson(r.assignments_json || ''),
    groupMembersRoles: '',
    authorOrSource: '',
    readingProgress: '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || r.created_at || '',
  };
}

function rowToGeneralProject(r: Record<string, string>): ProjectItem {
  const cat = r.category === 'group' ? 'group' : 'individual';
  return {
    id: r.id || '',
    name: r.name || 'Untitled Project',
    category: cat,
    description: r.description || '',
    goal: r.goal || '',
    priority: safePriority(r.priority || ''),
    status: safeStatus(r.status || ''),
    deadline: r.deadline || '',
    estimatedDuration: r.estimated_duration || '',
    nextAction: r.next_action || '',
    courseReferences: '',
    assignments: [],
    groupMembersRoles: r.group_members_roles || '',
    authorOrSource: '',
    readingProgress: '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || r.created_at || '',
  };
}

function rowToReadingEntry(r: Record<string, string>): ReadingEntry {
  return {
    id: r.id || '',
    title: r.title || 'Untitled Reading',
    author: r.author || '',
    type: safeReadingType(r.type || ''),
    currentProgress: r.current_progress || '',
    lastReadingDate: r.last_reading_date || '',
    status: safeStatus(r.status || ''),
    notes: r.notes || '',
    keyTakeaways: r.key_takeaways || '',
    goal: r.goal || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || r.created_at || '',
  };
}

function readingToProjectMirror(entry: ReadingEntry): ProjectItem {
  return {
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
}

function rowToProgressLog(r: Record<string, string>): ProgressLog {
  const rawCat = (r.category || 'general').trim();
  const category: ProjectCategory | 'general' =
    rawCat === 'course' || rawCat === 'individual' || rawCat === 'group' || rawCat === 'reading'
      ? rawCat
      : 'general';
  return {
    id: r.id || '',
    projectId: r.project_id?.trim() ? r.project_id.trim() : null,
    projectName: r.project_name || 'General',
    category,
    rawInput: r.raw_input || '',
    completedActivity: r.completed_activity || '',
    obstaclesOrRemaining: r.obstacles_or_remaining || '',
    nextAction: r.next_action || '',
    summary: r.summary || r.completed_activity || '',
    createdAt: r.created_at || '',
    confirmedAt: r.confirmed_at || r.created_at || '',
  };
}

function rowToInsight(r: Record<string, string>): DailyInsight {
  return {
    id: r.id || '',
    title: r.title || 'Untitled Insight',
    category: r.category || 'Reflection',
    tags: r.tags || '',
    content: r.content || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || r.created_at || '',
  };
}

function rowToWeeklyReview(r: Record<string, string>): WeeklyReview {
  return {
    id: r.id || '',
    weekStart: r.week_start || '',
    weekEnd: r.week_end || '',
    activitiesCompleted: r.activities_completed || '',
    academicProgress: r.academic_progress || '',
    individualProgress: r.individual_progress || '',
    groupProgress: r.group_progress || '',
    technicalDevelopment: r.technical_development || '',
    unfinishedTasks: r.unfinished_tasks || '',
    obstacles: r.obstacles || '',
    nextWeekPriorities: r.next_week_priorities || '',
    createdAt: r.created_at || '',
  };
}

export async function readWorkspaceFromSheets(
  spreadsheetId: string,
  bearerToken: string
): Promise<SheetsWorkspaceData> {
  const validId = validateSpreadsheetId(spreadsheetId);
  const inspection = await inspectSpreadsheet(validId, bearerToken);

  const tabsToFetch: RequiredSheetTab[] = [
    'ACADEMIC_TRACKER',
    'PROJECT_TRACKER',
    'TECHNICAL_PROGRESS',
    'READING_PROGRESS',
    'DAILY_INSIGHTS',
    'WEEKLY_REVIEW',
  ].filter((t): t is RequiredSheetTab =>
    inspection.presentTabs.includes(t as RequiredSheetTab)
  );

  const tableMap = new Map<RequiredSheetTab, ParsedSheetTable>();
  if (tabsToFetch.length > 0) {
    const query = tabsToFetch
      .map((t) => `ranges=${encodeURIComponent(escapeSheetTitle(t))}`)
      .join('&');
    const batch = await sheetsFetch<ValuesBatchGetResponse>(
      `${SHEETS_API_BASE}/${encodeURIComponent(validId)}/values:batchGet?${query}`,
      bearerToken
    );
    tabsToFetch.forEach((tab, idx) => {
      tableMap.set(tab, parseTableValues(batch.valueRanges?.[idx]?.values));
    });
  }

  const courses = (tableMap.get('ACADEMIC_TRACKER')?.rows ?? [])
    .filter((r) => Boolean(r.record.id && r.record.name))
    .map((r) => rowToCourseProject(r.record));

  const generalProjects = (tableMap.get('PROJECT_TRACKER')?.rows ?? [])
    .filter((r) => Boolean(r.record.id && r.record.name))
    .map((r) => rowToGeneralProject(r.record));

  const readings = (tableMap.get('READING_PROGRESS')?.rows ?? [])
    .filter((r) => Boolean(r.record.id && r.record.title))
    .map((r) => rowToReadingEntry(r.record))
    .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));

  const readingMirrors = readings.map(readingToProjectMirror);

  const progressLogs = (tableMap.get('TECHNICAL_PROGRESS')?.rows ?? [])
    .filter((r) => Boolean(r.record.id))
    .map((r) => rowToProgressLog(r.record))
    .sort((a, b) => (b.confirmedAt || b.createdAt).localeCompare(a.confirmedAt || a.createdAt));

  const insights = (tableMap.get('DAILY_INSIGHTS')?.rows ?? [])
    .filter((r) => Boolean(r.record.id && r.record.content))
    .map((r) => rowToInsight(r.record))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  const weeklyReviews = (tableMap.get('WEEKLY_REVIEW')?.rows ?? [])
    .filter((r) => Boolean(r.record.id))
    .map((r) => rowToWeeklyReview(r.record))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  return {
    spreadsheetId: validId,
    spreadsheetName: inspection.spreadsheetName,
    missingTabs: inspection.missingTabs,
    projects: [...courses, ...generalProjects, ...readingMirrors].sort((a, b) =>
      (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
    ),
    progressLogs,
    readings,
    insights,
    weeklyReviews,
    fetchedAt: new Date().toISOString(),
  };
}

export async function createProjectInSheets(
  spreadsheetId: string,
  payload: Record<string, unknown>,
  bearerToken: string
): Promise<{ project: ProjectItem; reading?: ReadingEntry; updatedRange: string }> {
  const category = safeProjectCategory(String(payload.category || 'individual'));
  const name = String(payload.name || '').trim().slice(0, 180);
  if (!name) throw new SheetsApiError(400, 'invalid_name', 'Nama project wajib diisi.');

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  if (category === 'course') {
    const assignments = Array.isArray(payload.assignments) ? payload.assignments : [];
    const { record, updatedRange } = await appendTabRecord(
      spreadsheetId,
      'ACADEMIC_TRACKER',
      {
        id,
        name,
        description: String(payload.description || '').trim().slice(0, 1500),
        goal: String(payload.goal || '').trim().slice(0, 500),
        priority: safePriority(String(payload.priority || 'medium')),
        status: safeStatus(String(payload.status || 'active')),
        deadline: String(payload.deadline || '').trim().slice(0, 20),
        estimated_duration: String(payload.estimatedDuration || '').trim().slice(0, 60),
        next_action: String(payload.nextAction || '').trim().slice(0, 300),
        course_references: String(payload.courseReferences || '').trim().slice(0, 1000),
        assignments_json: JSON.stringify(assignments),
        created_at: now,
        updated_at: now,
      },
      bearerToken
    );
    return { project: rowToCourseProject(record), updatedRange };
  }

  if (category === 'reading') {
    const { record, updatedRange } = await appendTabRecord(
      spreadsheetId,
      'READING_PROGRESS',
      {
        id,
        title: name,
        author: String(payload.authorOrSource || payload.author || '').trim().slice(0, 200),
        type: safeReadingType(String(payload.type || 'book')),
        current_progress: String(payload.readingProgress || payload.currentProgress || '')
          .trim()
          .slice(0, 160),
        last_reading_date: String(payload.lastReadingDate || '').trim().slice(0, 20),
        status: safeStatus(String(payload.status || 'active')),
        notes: String(payload.description || payload.notes || '').trim().slice(0, 2000),
        key_takeaways: String(payload.keyTakeaways || '').trim().slice(0, 2000),
        goal: String(payload.goal || '').trim().slice(0, 500),
        created_at: now,
        updated_at: now,
      },
      bearerToken
    );
    const reading = rowToReadingEntry(record);
    return { project: readingToProjectMirror(reading), reading, updatedRange };
  }

  const { record, updatedRange } = await appendTabRecord(
    spreadsheetId,
    'PROJECT_TRACKER',
    {
      id,
      category: category === 'group' ? 'group' : 'individual',
      name,
      description: String(payload.description || '').trim().slice(0, 1500),
      goal: String(payload.goal || '').trim().slice(0, 500),
      priority: safePriority(String(payload.priority || 'medium')),
      status: safeStatus(String(payload.status || 'active')),
      deadline: String(payload.deadline || '').trim().slice(0, 20),
      estimated_duration: String(payload.estimatedDuration || '').trim().slice(0, 60),
      next_action: String(payload.nextAction || '').trim().slice(0, 300),
      group_members_roles: String(payload.groupMembersRoles || '').trim().slice(0, 1000),
      created_at: now,
      updated_at: now,
    },
    bearerToken
  );
  return { project: rowToGeneralProject(record), updatedRange };
}

export async function updateProjectInSheets(
  spreadsheetId: string,
  id: string,
  categoryHint: ProjectCategory,
  payload: Record<string, unknown>,
  bearerToken: string
): Promise<{ project: ProjectItem; reading?: ReadingEntry; updatedRange: string }> {
  const now = new Date().toISOString();
  const patch: Record<string, string> = { updated_at: now };

  if (categoryHint === 'course') {
    if (typeof payload.name === 'string' && payload.name.trim()) patch.name = payload.name.trim();
    if (typeof payload.description === 'string') patch.description = payload.description.trim();
    if (typeof payload.goal === 'string') patch.goal = payload.goal.trim();
    if (typeof payload.priority === 'string') patch.priority = safePriority(payload.priority);
    if (typeof payload.status === 'string') patch.status = safeStatus(payload.status);
    if (typeof payload.deadline === 'string') patch.deadline = payload.deadline.trim();
    if (typeof payload.estimatedDuration === 'string') patch.estimated_duration = payload.estimatedDuration.trim();
    if (typeof payload.nextAction === 'string') patch.next_action = payload.nextAction.trim();
    if (typeof payload.courseReferences === 'string') patch.course_references = payload.courseReferences.trim();
    if (Array.isArray(payload.assignments)) patch.assignments_json = JSON.stringify(payload.assignments);
    const { record, updatedRange } = await updateTabRecordById(
      spreadsheetId,
      'ACADEMIC_TRACKER',
      id,
      patch,
      bearerToken
    );
    return { project: rowToCourseProject(record), updatedRange };
  }

  if (categoryHint === 'reading') {
    if (typeof payload.name === 'string' && payload.name.trim()) patch.title = payload.name.trim();
    if (typeof payload.title === 'string' && payload.title.trim()) patch.title = payload.title.trim();
    if (typeof payload.authorOrSource === 'string') patch.author = payload.authorOrSource.trim();
    if (typeof payload.author === 'string') patch.author = payload.author.trim();
    if (typeof payload.type === 'string') patch.type = safeReadingType(payload.type);
    if (typeof payload.readingProgress === 'string') patch.current_progress = payload.readingProgress.trim();
    if (typeof payload.currentProgress === 'string') patch.current_progress = payload.currentProgress.trim();
    if (typeof payload.lastReadingDate === 'string') patch.last_reading_date = payload.lastReadingDate.trim();
    if (typeof payload.status === 'string') patch.status = safeStatus(payload.status);
    if (typeof payload.description === 'string') patch.notes = payload.description.trim();
    if (typeof payload.notes === 'string') patch.notes = payload.notes.trim();
    if (typeof payload.keyTakeaways === 'string') patch.key_takeaways = payload.keyTakeaways.trim();
    if (typeof payload.goal === 'string') patch.goal = payload.goal.trim();
    const { record, updatedRange } = await updateTabRecordById(
      spreadsheetId,
      'READING_PROGRESS',
      id,
      patch,
      bearerToken
    );
    const reading = rowToReadingEntry(record);
    return { project: readingToProjectMirror(reading), reading, updatedRange };
  }

  if (typeof payload.name === 'string' && payload.name.trim()) patch.name = payload.name.trim();
  if (typeof payload.category === 'string') patch.category = payload.category === 'group' ? 'group' : 'individual';
  if (typeof payload.description === 'string') patch.description = payload.description.trim();
  if (typeof payload.goal === 'string') patch.goal = payload.goal.trim();
  if (typeof payload.priority === 'string') patch.priority = safePriority(payload.priority);
  if (typeof payload.status === 'string') patch.status = safeStatus(payload.status);
  if (typeof payload.deadline === 'string') patch.deadline = payload.deadline.trim();
  if (typeof payload.estimatedDuration === 'string') patch.estimated_duration = payload.estimatedDuration.trim();
  if (typeof payload.nextAction === 'string') patch.next_action = payload.nextAction.trim();
  if (typeof payload.groupMembersRoles === 'string') patch.group_members_roles = payload.groupMembersRoles.trim();

  const { record, updatedRange } = await updateTabRecordById(
    spreadsheetId,
    'PROJECT_TRACKER',
    id,
    patch,
    bearerToken
  );
  return { project: rowToGeneralProject(record), updatedRange };
}

export async function confirmProgressInSheets(
  spreadsheetId: string,
  payload: Record<string, unknown>,
  bearerToken: string
): Promise<{
  log: ProgressLog;
  updatedProject: ProjectItem | null;
  updatedRange: string;
}> {
  const completedActivity = String(payload.completedActivity || '').trim().slice(0, 800);
  const summary = String(payload.summary || '').trim().slice(0, 800);
  const rawInput = String(payload.rawInput || '').trim().slice(0, 1500);
  if (!completedActivity && !summary && !rawInput) {
    throw new SheetsApiError(400, 'empty_progress', 'Isi progress tidak boleh kosong.');
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const projectId = typeof payload.projectId === 'string' && payload.projectId.trim()
    ? payload.projectId.trim()
    : '';
  const projectName = String(payload.projectName || 'General').trim().slice(0, 180) || 'General';
  const rawCat = String(payload.category || 'general').trim();
  const category =
    rawCat === 'course' || rawCat === 'individual' || rawCat === 'group' || rawCat === 'reading'
      ? rawCat
      : 'general';
  const nextAction = String(payload.nextAction || '').trim().slice(0, 300);

  const { record, updatedRange } = await appendTabRecord(
    spreadsheetId,
    'TECHNICAL_PROGRESS',
    {
      id,
      project_id: projectId,
      project_name: projectName,
      category,
      raw_input: rawInput || summary || completedActivity,
      completed_activity: completedActivity || summary,
      obstacles_or_remaining: String(payload.obstaclesOrRemaining || '').trim().slice(0, 800),
      next_action: nextAction,
      summary: summary || completedActivity || rawInput,
      created_at: now,
      confirmed_at: now,
    },
    bearerToken
  );

  let updatedProject: ProjectItem | null = null;
  if (
    projectId &&
    nextAction &&
    payload.updateProjectNextAction !== false &&
    (category === 'course' || category === 'individual' || category === 'group')
  ) {
    try {
      const upd = await updateProjectInSheets(
        spreadsheetId,
        projectId,
        category,
        { nextAction },
        bearerToken
      );
      updatedProject = upd.project;
    } catch {
      // Log already safely appended; leave updatedProject null so UI reports accurately.
    }
  }

  return {
    log: rowToProgressLog(record),
    updatedProject,
    updatedRange,
  };
}

export async function createInsightInSheets(
  spreadsheetId: string,
  payload: Record<string, unknown>,
  bearerToken: string
): Promise<{ insight: DailyInsight; updatedRange: string }> {
  const content = String(payload.content || '').trim().slice(0, 4000);
  if (!content) throw new SheetsApiError(400, 'empty_insight', 'Isi insight tidak boleh kosong.');
  const now = new Date().toISOString();
  const { record, updatedRange } = await appendTabRecord(
    spreadsheetId,
    'DAILY_INSIGHTS',
    {
      id: crypto.randomUUID(),
      title: String(payload.title || 'Untitled Insight').trim().slice(0, 200) || 'Untitled Insight',
      category: String(payload.category || 'Reflection').trim().slice(0, 80) || 'Reflection',
      tags: String(payload.tags || '').trim().slice(0, 300),
      content,
      created_at: now,
      updated_at: now,
    },
    bearerToken
  );
  return { insight: rowToInsight(record), updatedRange };
}

export async function updateInsightInSheets(
  spreadsheetId: string,
  id: string,
  payload: Record<string, unknown>,
  bearerToken: string
): Promise<{ insight: DailyInsight; updatedRange: string }> {
  const patch: Record<string, string> = { updated_at: new Date().toISOString() };
  if (typeof payload.title === 'string' && payload.title.trim()) patch.title = payload.title.trim().slice(0, 200);
  if (typeof payload.category === 'string') patch.category = payload.category.trim().slice(0, 80);
  if (typeof payload.tags === 'string') patch.tags = payload.tags.trim().slice(0, 300);
  if (typeof payload.content === 'string' && payload.content.trim()) patch.content = payload.content.trim().slice(0, 4000);
  const { record, updatedRange } = await updateTabRecordById(
    spreadsheetId,
    'DAILY_INSIGHTS',
    id,
    patch,
    bearerToken
  );
  return { insight: rowToInsight(record), updatedRange };
}

export async function saveWeeklyReviewInSheets(
  spreadsheetId: string,
  payload: Record<string, unknown>,
  bearerToken: string
): Promise<{ review: WeeklyReview; updatedRange: string }> {
  const now = new Date().toISOString();
  const { record, updatedRange } = await appendTabRecord(
    spreadsheetId,
    'WEEKLY_REVIEW',
    {
      id: crypto.randomUUID(),
      week_start: String(payload.weekStart || '').trim().slice(0, 20),
      week_end: String(payload.weekEnd || '').trim().slice(0, 20),
      activities_completed: String(payload.activitiesCompleted || '').trim().slice(0, 2000),
      academic_progress: String(payload.academicProgress || '').trim().slice(0, 1500),
      individual_progress: String(payload.individualProgress || '').trim().slice(0, 1500),
      group_progress: String(payload.groupProgress || '').trim().slice(0, 1500),
      technical_development: String(payload.technicalDevelopment || '').trim().slice(0, 1500),
      unfinished_tasks: String(payload.unfinishedTasks || '').trim().slice(0, 1500),
      obstacles: String(payload.obstacles || '').trim().slice(0, 1500),
      next_week_priorities: String(payload.nextWeekPriorities || '').trim().slice(0, 1500),
      created_at: now,
    },
    bearerToken
  );
  return { review: rowToWeeklyReview(record), updatedRange };
}

/**
 * Explicit user-triggered live CRUD verification against TECHNICAL_PROGRESS.
 * Creates one clearly labeled test record, reads it back by ID, and updates it once.
 */
export async function runLiveSheetsSelfTest(
  spreadsheetId: string,
  bearerToken: string
): Promise<{
  ok: boolean;
  steps: { name: string; ok: boolean; detail: string }[];
  testRecordId: string | null;
}> {
  const steps: { name: string; ok: boolean; detail: string }[] = [];
  let testRecordId: string | null = null;

  // 1. Read spreadsheet metadata & tabs
  const inspection = await inspectSpreadsheet(spreadsheetId, bearerToken);
  steps.push({
    name: 'Read spreadsheet metadata',
    ok: true,
    detail: `"${inspection.spreadsheetName}" — ${inspection.presentTabs.length}/8 tab wajib tersedia.`,
  });

  if (inspection.missingTabs.includes('TECHNICAL_PROGRESS')) {
    steps.push({
      name: 'Append test progress log',
      ok: false,
      detail: 'Tab TECHNICAL_PROGRESS belum ada. Setujui pembuatan tab terlebih dahulu.',
    });
    return { ok: false, steps, testRecordId };
  }

  // 2. Append one clearly tagged test progress log
  const now = new Date().toISOString();
  testRecordId = `selftest-${crypto.randomUUID().slice(0, 8)}`;
  const appended = await appendTabRecord(
    spreadsheetId,
    'TECHNICAL_PROGRESS',
    {
      id: testRecordId,
      project_id: '',
      project_name: 'Connection Test',
      category: 'general',
      raw_input: '[SELF-TEST] Verifikasi koneksi tulis ke BECOMING_DATABASE.',
      completed_activity: '[SELF-TEST] Write test berhasil',
      obstacles_or_remaining: '',
      next_action: 'Hapus baris ini jika tidak diperlukan',
      summary: '[SELF-TEST] Initial write confirmed',
      created_at: now,
      confirmed_at: now,
    },
    bearerToken
  );
  steps.push({
    name: 'Create (append) progress log',
    ok: true,
    detail: `Baris ditambahkan di ${appended.updatedRange} (ID: ${testRecordId}).`,
  });

  // 3. Read back by ID
  const tableAfterWrite = await readTabTable(spreadsheetId, 'TECHNICAL_PROGRESS', bearerToken);
  const found = tableAfterWrite.rows.find((r) => r.record.id === testRecordId);
  if (!found) {
    steps.push({
      name: 'Read back progress log',
      ok: false,
      detail: `Record ID ${testRecordId} tidak ditemukan saat dibaca ulang.`,
    });
    return { ok: false, steps, testRecordId };
  }
  steps.push({
    name: 'Read back progress log',
    ok: true,
    detail: `Record ditemukan di baris ${found.rowNumber} ("${found.record.summary}").`,
  });

  // 4. Update the same record by ID
  const updated = await updateTabRecordById(
    spreadsheetId,
    'TECHNICAL_PROGRESS',
    testRecordId,
    {
      summary: '[SELF-TEST] Update confirmed via Google Sheets API',
    },
    bearerToken
  );
  steps.push({
    name: 'Update existing record',
    ok: true,
    detail: `Baris diperbarui di ${updated.updatedRange}.`,
  });

  return { ok: true, steps, testRecordId };
}
