import dotenv from 'dotenv';
dotenv.config();

import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  buildPublicSummary,
  isValidModeId,
  isValidSectionId,
  loadContextStore,
  loadRevisions,
  resetToInitialImport,
  updateActiveMode,
  updateSection,
} from './server/contextStore';
import {
  createProject,
  deleteProgressLog,
  deleteProject,
  loadExecutionState,
  saveConfirmedProgressLog,
  updateProject,
} from './server/executionStore';
import { parseProgressWithGemini } from './server/progressParser';
import { suggestInsightMetadata } from './server/insightTagger';
import { generateWeeklyWrapUpDraft } from './server/weeklyWrapUp';
import {
  clearSheetsConnectionMeta,
  confirmProgressInSheets,
  createInsightInSheets,
  createProjectInSheets,
  inspectSpreadsheet,
  loadSheetsConnectionMeta,
  readWorkspaceFromSheets,
  runLiveSheetsSelfTest,
  saveWeeklyReviewInSheets,
  setupApprovedTabs,
  SheetsApiError,
  updateInsightInSheets,
  updateProjectInSheets,
} from './server/googleSheets';
import { buildServerSystemInstruction } from './server/contextPrompt';
import { DEFAULT_GEMINI_MODEL, getGeminiClient, isGeminiConfigured } from './server/gemini';
import type { ProjectCategory, WorkflowId } from './src/types/becoming';

const VALID_WORKFLOWS = new Set<WorkflowId>([
  'general',
  'morning_briefing',
  'decision_analysis',
  'code_review',
]);

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

function sanitizeMessages(raw: unknown): IncomingMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => {
      const role: 'user' | 'assistant' = item.role === 'assistant' ? 'assistant' : 'user';
      const content = typeof item.content === 'string' ? item.content.trim().slice(0, 6000) : '';
      return { role, content };
    })
    .filter((m) => m.content.length > 0)
    .slice(-16);
}

function formatConversationInput(messages: IncomingMessage[]): string {
  if (messages.length === 1 && messages[0].role === 'user') {
    return messages[0].content;
  }
  const transcript = messages
    .map((m) => `${m.role === 'user' ? 'User' : 'BECOMING'}: ${m.content}`)
    .join('\n\n');
  return `Continue the conversation below as BECOMING. Respond directly to the latest User message.\n\n${transcript}`;
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('gemini_api_key is not configured')) {
    return {
      status: 503,
      message: 'GEMINI_API_KEY belum dikonfigurasi. Silakan periksa Settings > Secrets.',
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'API key Gemini ditolak atau tidak memiliki izin. Silakan periksa Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'Kuota Gemini API tercapai. Coba lagi sebentar atau periksa tier billing di Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: `Model (${DEFAULT_GEMINI_MODEL}) tidak ditemukan oleh API.`,
    };
  }
  return {
    status: 502,
    message: raw.length > 0 && raw.length < 300 ? raw : 'Gagal menghubungi Gemini. Silakan coba lagi.',
  };
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  loadContextStore();
  loadExecutionState();

  app.use(express.json({ limit: '512kb' }));

  // Prevent raw uploaded PERSONAL_CONTEXT documents from being served publicly.
  app.use((req: Request, res: Response, next: NextFunction) => {
    let decodedPath = '';
    try {
      decodedPath = decodeURIComponent(req.path || '').toUpperCase();
    } catch {
      res.status(400).json({ error: 'Malformed request path.' });
      return;
    }
    if (decodedPath.includes('PERSONAL_CONTEXT')) {
      res.status(403).json({ error: 'Raw personal context documents are not publicly served.' });
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      geminiConfigured: isGeminiConfigured(),
      model: DEFAULT_GEMINI_MODEL,
    });
  });

  // --- Context & Review Routes ---
  app.get('/api/context/summary', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildPublicSummary(isGeminiConfigured()));
  });

  app.get('/api/context/review', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const store = loadContextStore();
    res.json({
      documentMeta: store.documentMeta,
      activeMode: store.activeMode,
      sections: store.sections,
      geminiConfigured: isGeminiConfigured(),
    });
  });

  app.patch('/api/context/section/:sectionId', (req: Request, res: Response) => {
    const sectionId = String(req.params.sectionId || '');
    if (!isValidSectionId(sectionId)) {
      res.status(400).json({ error: 'Invalid profile section identifier.' });
      return;
    }
    const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : null;
    if (!body || typeof body.data !== 'object' || body.data === null) {
      res.status(400).json({ error: 'Missing section data payload.' });
      return;
    }
    const changeNote = typeof body.changeNote === 'string' ? body.changeNote : undefined;
    const { store, revision } = updateSection(sectionId, body.data as Record<string, unknown>, changeNote);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      documentMeta: store.documentMeta,
      section: store.sections[sectionId],
      revision,
    });
  });

  app.patch('/api/context/mode', (req: Request, res: Response) => {
    const mode = typeof req.body?.mode === 'string' ? req.body.mode : '';
    if (!isValidModeId(mode)) {
      res.status(400).json({ error: 'Invalid working mode.' });
      return;
    }
    const { store, revision } = updateActiveMode(mode);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      activeMode: store.activeMode,
      documentMeta: store.documentMeta,
      revision,
    });
  });

  app.get('/api/context/revisions', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ revisions: loadRevisions() });
  });

  app.get('/api/context/export', (_req: Request, res: Response) => {
    const store = loadContextStore();
    const revisions = loadRevisions();
    const execution = loadExecutionState();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="becoming-backup-rev-${store.documentMeta.revisionNumber}.json"`
    );
    res.send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          notice: 'Structured backup of BECOMING context, projects, and confirmed progress logs.',
          context: store,
          revisions,
          execution,
        },
        null,
        2
      )
    );
  });

  app.post('/api/context/reset', (req: Request, res: Response) => {
    if (req.body?.confirm !== true) {
      res.status(400).json({ error: 'Reset confirmation required.' });
      return;
    }
    const { store, revision } = resetToInitialImport();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      documentMeta: store.documentMeta,
      activeMode: store.activeMode,
      sections: store.sections,
      revision,
    });
  });

  // --- Tahap 1: Academic & Project Hub + Quick Progress Logger ---
  app.get('/api/execution', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(loadExecutionState());
  });

  app.post('/api/projects', (req: Request, res: Response) => {
    const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : null;
    if (!body) {
      res.status(400).json({ error: 'Invalid project payload.' });
      return;
    }
    try {
      const project = createProject(body);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ saved: true, project });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal membuat project.' });
    }
  });

  app.patch('/api/projects/:id', (req: Request, res: Response) => {
    const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : {};
    const project = updateProject(String(req.params.id || ''), body);
    if (!project) {
      res.status(404).json({ error: 'Project tidak ditemukan.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ saved: true, project });
  });

  app.delete('/api/projects/:id', (req: Request, res: Response) => {
    const ok = deleteProject(String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'Project tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/progress/parse', async (req: Request, res: Response) => {
    const rawInput = typeof req.body?.rawInput === 'string' ? req.body.rawInput.trim().slice(0, 1500) : '';
    if (!rawInput) {
      res.status(400).json({ error: 'Tuliskan progres yang ingin dicatat terlebih dahulu.' });
      return;
    }
    if (!isGeminiConfigured()) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi. Periksa Settings > Secrets untuk analisis otomatis.',
      });
      return;
    }

    try {
      const state = loadExecutionState();
      const draft = await parseProgressWithGemini(rawInput, state.projects);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        saved: false,
        draft,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  app.post('/api/progress/confirm', (req: Request, res: Response) => {
    const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : null;
    if (!body) {
      res.status(400).json({ error: 'Invalid progress payload.' });
      return;
    }
    try {
      const result = saveConfirmedProgressLog(body);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({
        saved: true,
        log: result.log,
        updatedProject: result.updatedProject,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan progress log.' });
    }
  });

  app.delete('/api/progress/:id', (req: Request, res: Response) => {
    const ok = deleteProgressLog(String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'Progress log tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  });

  // --- Google Sheets (BECOMING_DATABASE) Routes ---
  const getBearerOrFail = (req: Request, res: Response): string | null => {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ') || auth.slice(7).trim().length < 10) {
      res.status(401).json({
        code: 'missing_token',
        error: 'Silakan masuk dengan Google terlebih dahulu untuk mengakses Google Sheets.',
      });
      return null;
    }
    return auth;
  };

  const handleSheetsError = (err: unknown, res: Response) => {
    if (err instanceof SheetsApiError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal berkomunikasi dengan Google Sheets.',
      code: 'sheets_error',
    });
  };

  const getActiveSpreadsheetId = (req: Request, res: Response): string | null => {
    const fromHeader = typeof req.headers['x-spreadsheet-id'] === 'string'
      ? req.headers['x-spreadsheet-id'].trim()
      : '';
    const fromQuery = typeof req.query.spreadsheetId === 'string' ? req.query.spreadsheetId.trim() : '';
    const fromBody =
      typeof req.body === 'object' && req.body !== null && typeof (req.body as Record<string, unknown>).spreadsheetId === 'string'
        ? String((req.body as Record<string, unknown>).spreadsheetId).trim()
        : '';
    const saved = loadSheetsConnectionMeta().spreadsheetId || '';
    const id = fromBody || fromHeader || fromQuery || saved;
    if (!id) {
      res.status(400).json({
        code: 'no_spreadsheet',
        error: 'Belum ada spreadsheet BECOMING_DATABASE yang dipilih. Gunakan Connect Google Sheets.',
      });
      return null;
    }
    return id;
  };

  app.get('/api/sheets/connection', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(loadSheetsConnectionMeta());
  });

  app.delete('/api/sheets/connection', (_req: Request, res: Response) => {
    clearSheetsConnectionMeta();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, connected: false });
  });

  app.post('/api/sheets/inspect', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    try {
      const inspection = await inspectSpreadsheet(spreadsheetId, bearer);
      res.setHeader('Cache-Control', 'no-store');
      res.json(inspection);
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.post('/api/sheets/setup-tabs', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    if (req.body?.confirm !== true) {
      res.status(400).json({ error: 'Persetujuan eksplisit diperlukan sebelum membuat atau mengubah tab.' });
      return;
    }
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    const tabsToCreate = Array.isArray(req.body?.tabsToCreate)
      ? req.body.tabsToCreate.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const initEmptyHeaderTabs = Array.isArray(req.body?.initEmptyHeaderTabs)
      ? req.body.initEmptyHeaderTabs.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    try {
      const updatedInspection = await setupApprovedTabs(
        spreadsheetId,
        bearer,
        tabsToCreate,
        initEmptyHeaderTabs
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, inspection: updatedInspection });
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.get('/api/sheets/workspace', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    try {
      const data = await readWorkspaceFromSheets(spreadsheetId, bearer);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.post('/api/sheets/projects', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    try {
      const result = await createProjectInSheets(
        spreadsheetId,
        (req.body as Record<string, unknown>) || {},
        bearer
      );
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ saved: true, ...result });
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.patch('/api/sheets/projects/:id', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    const body = (req.body as Record<string, unknown>) || {};
    const rawCat = String(body.category || 'individual');
    const categoryHint: ProjectCategory =
      rawCat === 'course' || rawCat === 'group' || rawCat === 'reading' ? rawCat : 'individual';
    try {
      const result = await updateProjectInSheets(
        spreadsheetId,
        String(req.params.id || ''),
        categoryHint,
        body,
        bearer
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ saved: true, ...result });
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.post('/api/sheets/progress/parse', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    const rawInput = typeof req.body?.rawInput === 'string' ? req.body.rawInput.trim().slice(0, 1500) : '';
    if (!rawInput) {
      res.status(400).json({ error: 'Tuliskan progres yang ingin dicatat terlebih dahulu.' });
      return;
    }
    if (!isGeminiConfigured()) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi. Periksa Settings > Secrets.',
      });
      return;
    }
    try {
      const ws = await readWorkspaceFromSheets(spreadsheetId, bearer);
      const draft = await parseProgressWithGemini(rawInput, ws.projects);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ saved: false, draft });
    } catch (err) {
      if (err instanceof SheetsApiError) {
        handleSheetsError(err, res);
        return;
      }
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  app.post('/api/sheets/progress/confirm', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    try {
      const result = await confirmProgressInSheets(
        spreadsheetId,
        (req.body as Record<string, unknown>) || {},
        bearer
      );
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ saved: true, ...result });
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.post('/api/sheets/reading', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    try {
      const body = (req.body as Record<string, unknown>) || {};
      const result = await createProjectInSheets(
        spreadsheetId,
        { ...body, category: 'reading', name: body.title || body.name },
        bearer
      );
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ saved: true, reading: result.reading, project: result.project, updatedRange: result.updatedRange });
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.patch('/api/sheets/reading/:id', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    try {
      const body = (req.body as Record<string, unknown>) || {};
      const result = await updateProjectInSheets(
        spreadsheetId,
        String(req.params.id || ''),
        'reading',
        body,
        bearer
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ saved: true, reading: result.reading, project: result.project, updatedRange: result.updatedRange });
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.post('/api/insights/suggest-meta', async (req: Request, res: Response) => {
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!content) {
      res.status(400).json({ error: 'Tuliskan isi insight terlebih dahulu.' });
      return;
    }
    if (!isGeminiConfigured()) {
      res.status(503).json({ error: 'GEMINI_API_KEY belum aktif di Settings > Secrets.' });
      return;
    }
    try {
      const meta = await suggestInsightMetadata(content);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ saved: false, ...meta });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  app.post('/api/sheets/insights', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    try {
      const result = await createInsightInSheets(
        spreadsheetId,
        (req.body as Record<string, unknown>) || {},
        bearer
      );
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ saved: true, ...result });
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.patch('/api/sheets/insights/:id', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    try {
      const result = await updateInsightInSheets(
        spreadsheetId,
        String(req.params.id || ''),
        (req.body as Record<string, unknown>) || {},
        bearer
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ saved: true, ...result });
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.post('/api/sheets/weekly-review/generate', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    if (!isGeminiConfigured()) {
      res.status(503).json({ error: 'GEMINI_API_KEY belum aktif di Settings > Secrets.' });
      return;
    }
    const weekStart = typeof req.body?.weekStart === 'string' ? req.body.weekStart.trim() : '';
    const weekEnd = typeof req.body?.weekEnd === 'string' ? req.body.weekEnd.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart) || !/^\d{4}-\d{2}-\d{2}$/.test(weekEnd)) {
      res.status(400).json({ error: 'Rentang tanggal minggu tidak valid (YYYY-MM-DD).' });
      return;
    }
    try {
      const ws = await readWorkspaceFromSheets(spreadsheetId, bearer);
      const logsInWeek = ws.progressLogs.filter((l) => {
        const day = (l.confirmedAt || l.createdAt).slice(0, 10);
        return day >= weekStart && day <= weekEnd;
      });
      const draft = await generateWeeklyWrapUpDraft({
        weekStart,
        weekEnd,
        logs: logsInWeek,
        projects: ws.projects,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ saved: false, logCount: logsInWeek.length, draft });
    } catch (err) {
      if (err instanceof SheetsApiError) {
        handleSheetsError(err, res);
        return;
      }
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  app.post('/api/sheets/weekly-review/save', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    try {
      const result = await saveWeeklyReviewInSheets(
        spreadsheetId,
        (req.body as Record<string, unknown>) || {},
        bearer
      );
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ saved: true, ...result });
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  app.post('/api/sheets/self-test', async (req: Request, res: Response) => {
    const bearer = getBearerOrFail(req, res);
    if (!bearer) return;
    if (req.body?.confirm !== true) {
      res.status(400).json({ error: 'Konfirmasi diperlukan sebelum menjalankan uji tulis ke Google Sheets.' });
      return;
    }
    const spreadsheetId = getActiveSpreadsheetId(req, res);
    if (!spreadsheetId) return;
    try {
      const report = await runLiveSheetsSelfTest(spreadsheetId, bearer);
      res.setHeader('Cache-Control', 'no-store');
      res.json(report);
    } catch (err) {
      handleSheetsError(err, res);
    }
  });

  // --- BECOMING AI Streaming Chat ---
  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    const messages = sanitizeMessages(req.body?.messages);
    if (messages.length === 0) {
      res.status(400).json({ error: 'Masukkan pesan terlebih dahulu.' });
      return;
    }

    const store = loadContextStore();
    const execution = loadExecutionState();
    const requestedMode =
      typeof req.body?.mode === 'string' && isValidModeId(req.body.mode)
        ? req.body.mode
        : store.activeMode;
    const requestedWorkflow: WorkflowId =
      typeof req.body?.workflow === 'string' && VALID_WORKFLOWS.has(req.body.workflow as WorkflowId)
        ? (req.body.workflow as WorkflowId)
        : 'general';

    if (!isGeminiConfigured()) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi. Periksa Settings > Secrets.',
      });
      return;
    }

    const { systemInstruction, includedSections } = buildServerSystemInstruction(
      store,
      requestedMode,
      requestedWorkflow,
      execution
    );

    const promptInput = formatConversationInput(messages);

    try {
      const ai = getGeminiClient();
      const stream = await ai.interactions.create({
        model: DEFAULT_GEMINI_MODEL,
        input: promptInput,
        system_instruction: systemInstruction,
        store: false,
        stream: true,
      });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const writeEvent = (event: string, payload: unknown) => {
        res.write(`event: ${event}\n`);
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      };

      writeEvent('meta', {
        mode: requestedMode,
        workflow: requestedWorkflow,
        includedSections,
        model: DEFAULT_GEMINI_MODEL,
      });

      let emittedText = false;
      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          emittedText = true;
          writeEvent('delta', { text: event.delta.text });
        }
      }

      if (!emittedText) {
        writeEvent('error', { message: 'Gemini mengembalikan respons kosong.' });
      } else {
        writeEvent('done', { ok: true });
      }
      res.end();
    } catch (err) {
      const classified = classifyGeminiError(err);
      if (!res.headersSent) {
        res.status(classified.status).json({ error: classified.message });
      } else {
        res.write(`event: error\n`);
        res.write(`data: ${JSON.stringify({ message: classified.message })}\n\n`);
        res.end();
      }
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`BECOMING server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BECOMING server:', err);
  process.exit(1);
});
