import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  CourseAssignment,
  ExecutionState,
  ProgressLog,
  ProjectCategory,
  ProjectItem,
  ProjectPriority,
  ProjectStatus,
} from '../src/types/becoming';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const EXECUTION_FILE = path.join(DATA_DIR, 'becoming_execution.json');

const VALID_CATEGORIES = new Set<ProjectCategory>(['course', 'individual', 'group', 'reading']);
const VALID_PRIORITIES = new Set<ProjectPriority>(['high', 'medium', 'low']);
const VALID_STATUSES = new Set<ProjectStatus>(['planned', 'active', 'on_hold', 'completed']);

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

function cleanStr(value: unknown, maxLen = 400): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function cleanDate(value: unknown): string {
  const s = cleanStr(value, 20);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function cleanAssignments(raw: unknown): CourseAssignment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .slice(0, 30)
    .map((item) => {
      const status =
        item.status === 'submitted' || item.status === 'completed' ? item.status : 'open';
      return {
        id: cleanStr(item.id, 60) || crypto.randomUUID(),
        title: cleanStr(item.title, 180) || 'Assignment',
        deadline: cleanDate(item.deadline),
        status,
      };
    });
}

export function loadExecutionState(): ExecutionState {
  ensureDataDir();
  if (!fs.existsSync(EXECUTION_FILE)) {
    const initial: ExecutionState = {
      projects: [],
      progressLogs: [],
      storageMode: 'local_json',
    };
    writeJsonAtomic(EXECUTION_FILE, initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(EXECUTION_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ExecutionState>;
    return {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      progressLogs: Array.isArray(parsed.progressLogs) ? parsed.progressLogs : [],
      storageMode: 'local_json',
    };
  } catch {
    const fallback: ExecutionState = {
      projects: [],
      progressLogs: [],
      storageMode: 'local_json',
    };
    writeJsonAtomic(EXECUTION_FILE, fallback);
    return fallback;
  }
}

export function createProject(payload: Record<string, unknown>): ProjectItem {
  const name = cleanStr(payload.name, 160);
  if (!name) {
    throw new Error('Nama project wajib diisi.');
  }
  const category: ProjectCategory =
    typeof payload.category === 'string' && VALID_CATEGORIES.has(payload.category as ProjectCategory)
      ? (payload.category as ProjectCategory)
      : 'individual';
  const priority: ProjectPriority =
    typeof payload.priority === 'string' && VALID_PRIORITIES.has(payload.priority as ProjectPriority)
      ? (payload.priority as ProjectPriority)
      : 'medium';
  const status: ProjectStatus =
    typeof payload.status === 'string' && VALID_STATUSES.has(payload.status as ProjectStatus)
      ? (payload.status as ProjectStatus)
      : 'active';

  const now = new Date().toISOString();
  const project: ProjectItem = {
    id: crypto.randomUUID(),
    name,
    category,
    description: cleanStr(payload.description, 1000),
    goal: cleanStr(payload.goal, 400),
    priority,
    status,
    deadline: cleanDate(payload.deadline),
    estimatedDuration: cleanStr(payload.estimatedDuration, 60),
    nextAction: cleanStr(payload.nextAction, 300),
    courseReferences: cleanStr(payload.courseReferences, 1000),
    assignments: cleanAssignments(payload.assignments),
    groupMembersRoles: cleanStr(payload.groupMembersRoles, 1000),
    authorOrSource: cleanStr(payload.authorOrSource, 200),
    readingProgress: cleanStr(payload.readingProgress, 120),
    createdAt: now,
    updatedAt: now,
  };

  const state = loadExecutionState();
  state.projects = [project, ...state.projects].slice(0, 300);
  writeJsonAtomic(EXECUTION_FILE, state);
  return project;
}

export function updateProject(id: string, payload: Record<string, unknown>): ProjectItem | null {
  const state = loadExecutionState();
  const idx = state.projects.findIndex((p) => p.id === id);
  if (idx === -1) return null;

  const cur = state.projects[idx];
  const updated: ProjectItem = {
    ...cur,
    name: typeof payload.name === 'string' && payload.name.trim() ? cleanStr(payload.name, 160) : cur.name,
    category:
      typeof payload.category === 'string' && VALID_CATEGORIES.has(payload.category as ProjectCategory)
        ? (payload.category as ProjectCategory)
        : cur.category,
    description: typeof payload.description === 'string' ? cleanStr(payload.description, 1000) : cur.description,
    goal: typeof payload.goal === 'string' ? cleanStr(payload.goal, 400) : cur.goal,
    priority:
      typeof payload.priority === 'string' && VALID_PRIORITIES.has(payload.priority as ProjectPriority)
        ? (payload.priority as ProjectPriority)
        : cur.priority,
    status:
      typeof payload.status === 'string' && VALID_STATUSES.has(payload.status as ProjectStatus)
        ? (payload.status as ProjectStatus)
        : cur.status,
    deadline: typeof payload.deadline === 'string' ? cleanDate(payload.deadline) : cur.deadline,
    estimatedDuration:
      typeof payload.estimatedDuration === 'string' ? cleanStr(payload.estimatedDuration, 60) : cur.estimatedDuration,
    nextAction: typeof payload.nextAction === 'string' ? cleanStr(payload.nextAction, 300) : cur.nextAction,
    courseReferences:
      typeof payload.courseReferences === 'string' ? cleanStr(payload.courseReferences, 1000) : cur.courseReferences,
    assignments: Array.isArray(payload.assignments) ? cleanAssignments(payload.assignments) : cur.assignments,
    groupMembersRoles:
      typeof payload.groupMembersRoles === 'string' ? cleanStr(payload.groupMembersRoles, 1000) : cur.groupMembersRoles,
    authorOrSource:
      typeof payload.authorOrSource === 'string' ? cleanStr(payload.authorOrSource, 200) : cur.authorOrSource,
    readingProgress:
      typeof payload.readingProgress === 'string' ? cleanStr(payload.readingProgress, 120) : cur.readingProgress,
    updatedAt: new Date().toISOString(),
  };

  state.projects[idx] = updated;
  writeJsonAtomic(EXECUTION_FILE, state);
  return updated;
}

export function deleteProject(id: string): boolean {
  const state = loadExecutionState();
  const next = state.projects.filter((p) => p.id !== id);
  if (next.length === state.projects.length) return false;
  state.projects = next;
  writeJsonAtomic(EXECUTION_FILE, state);
  return true;
}

export function saveConfirmedProgressLog(payload: Record<string, unknown>): {
  log: ProgressLog;
  updatedProject: ProjectItem | null;
} {
  const state = loadExecutionState();
  const completedActivity = cleanStr(payload.completedActivity, 600);
  const summary = cleanStr(payload.summary, 600);
  const rawInput = cleanStr(payload.rawInput, 1500);
  if (!completedActivity && !summary && !rawInput) {
    throw new Error('Isi progress tidak boleh kosong.');
  }

  let projectId: string | null = null;
  let projectName = cleanStr(payload.projectName, 160) || 'General';
  let category: ProjectCategory | 'general' =
    typeof payload.category === 'string' && VALID_CATEGORIES.has(payload.category as ProjectCategory)
      ? (payload.category as ProjectCategory)
      : 'general';

  let updatedProject: ProjectItem | null = null;
  const requestedProjectId = cleanStr(payload.projectId, 100);
  if (requestedProjectId) {
    const idx = state.projects.findIndex((p) => p.id === requestedProjectId);
    if (idx !== -1) {
      const target = state.projects[idx];
      projectId = target.id;
      projectName = target.name;
      category = target.category;
      const nextAct = cleanStr(payload.nextAction, 300);
      const shouldUpdateNextAction = payload.updateProjectNextAction !== false && nextAct.length > 0;
      if (shouldUpdateNextAction) {
        updatedProject = {
          ...target,
          nextAction: nextAct,
          updatedAt: new Date().toISOString(),
        };
        state.projects[idx] = updatedProject;
      }
    }
  }

  const now = new Date().toISOString();
  const log: ProgressLog = {
    id: crypto.randomUUID(),
    projectId,
    projectName,
    category,
    rawInput: rawInput || summary || completedActivity,
    completedActivity: completedActivity || summary,
    obstaclesOrRemaining: cleanStr(payload.obstaclesOrRemaining, 600),
    nextAction: cleanStr(payload.nextAction, 300),
    summary: summary || completedActivity || rawInput,
    createdAt: now,
    confirmedAt: now,
  };

  state.progressLogs = [log, ...state.progressLogs].slice(0, 1000);
  writeJsonAtomic(EXECUTION_FILE, state);
  return { log, updatedProject };
}

export function deleteProgressLog(id: string): boolean {
  const state = loadExecutionState();
  const next = state.progressLogs.filter((l) => l.id !== id);
  if (next.length === state.progressLogs.length) return false;
  state.progressLogs = next;
  writeJsonAtomic(EXECUTION_FILE, state);
  return true;
}
