import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  SECTION_LABELS,
  type ContextRevisionEntry,
  type ContextSectionId,
  type PersonalContextStore,
  type PublicSummaryResponse,
  type WorkingModeId,
} from '../src/types/becoming';
import { createInitialContextStore } from './initialContext';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const CONTEXT_FILE = path.join(DATA_DIR, 'personal_context.json');
const REVISIONS_FILE = path.join(DATA_DIR, 'context_revisions.json');

const VALID_SECTION_IDS = new Set<ContextSectionId>([
  'stable_profile',
  'long_term_goals',
  'current_priorities',
  'learning_preferences',
  'career_direction',
  'interaction_and_rules',
]);

const VALID_MODES = new Set<WorkingModeId>([
  'normal_growth',
  'busy_academic',
  'low_capacity',
  'opportunity',
]);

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

export function isValidSectionId(id: string): id is ContextSectionId {
  return VALID_SECTION_IDS.has(id as ContextSectionId);
}

export function isValidModeId(id: string): id is WorkingModeId {
  return VALID_MODES.has(id as WorkingModeId);
}

export function loadContextStore(): PersonalContextStore {
  ensureDataDir();
  if (!fs.existsSync(CONTEXT_FILE)) {
    const initial = createInitialContextStore();
    writeJsonAtomic(CONTEXT_FILE, initial);
    const initialRevisions: ContextRevisionEntry[] = [
      {
        id: crypto.randomUUID(),
        revisionNumber: 1,
        timestamp: initial.documentMeta.lastModifiedAt,
        sectionId: 'system',
        sectionTitle: 'Initial Import',
        action: 'initial_import',
        summary:
          'Imported PERSONAL_CONTEXT v1.0 (January 2027) into structured server-side JSON storage. No live Google Workspace connection claimed.',
      },
    ];
    writeJsonAtomic(REVISIONS_FILE, initialRevisions);
    return initial;
  }

  try {
    const raw = fs.readFileSync(CONTEXT_FILE, 'utf8');
    return JSON.parse(raw) as PersonalContextStore;
  } catch {
    const fallback = createInitialContextStore();
    writeJsonAtomic(CONTEXT_FILE, fallback);
    return fallback;
  }
}

export function loadRevisions(): ContextRevisionEntry[] {
  ensureDataDir();
  if (!fs.existsSync(REVISIONS_FILE)) {
    loadContextStore();
  }
  try {
    const raw = fs.readFileSync(REVISIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ContextRevisionEntry[]) : [];
  } catch {
    return [];
  }
}

function appendRevision(entry: Omit<ContextRevisionEntry, 'id'>): ContextRevisionEntry {
  const existing = loadRevisions();
  const fullEntry: ContextRevisionEntry = {
    id: crypto.randomUUID(),
    ...entry,
  };
  const updated = [fullEntry, ...existing].slice(0, 100);
  writeJsonAtomic(REVISIONS_FILE, updated);
  return fullEntry;
}

function sanitizeString(value: unknown, maxLength = 2500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function sanitizeStringArray(value: unknown, maxItems = 40, maxLen = 400): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => sanitizeString(item, maxLen))
    .filter((item) => item.length > 0)
    .slice(0, maxItems);
}

function sanitizeGovernance(input: unknown, current: PersonalContextStore['sections'][ContextSectionId]['meta']) {
  const src = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const status = src.status === 'verified' ? 'verified' : src.status === 'needs_review' ? 'needs_review' : current.status;
  const includeInGemini = typeof src.includeInGemini === 'boolean' ? src.includeInGemini : current.includeInGemini;
  const reviewNote = typeof src.reviewNote === 'string' ? sanitizeString(src.reviewNote, 600) : current.reviewNote;
  return {
    ...current,
    status,
    includeInGemini,
    reviewNote,
    lastReviewedAt: new Date().toISOString(),
  };
}

export function updateSection(
  sectionId: ContextSectionId,
  payload: Record<string, unknown>,
  changeNote?: string
): { store: PersonalContextStore; revision: ContextRevisionEntry } {
  const store = loadContextStore();
  const now = new Date().toISOString();
  const nextRevision = store.documentMeta.revisionNumber + 1;

  if (sectionId === 'stable_profile') {
    const cur = store.sections.stable_profile;
    store.sections.stable_profile = {
      ...cur,
      meta: sanitizeGovernance(payload.meta, cur.meta),
      backgroundSummary: typeof payload.backgroundSummary === 'string' ? sanitizeString(payload.backgroundSummary) : cur.backgroundSummary,
      institution: typeof payload.institution === 'string' ? sanitizeString(payload.institution, 200) : cur.institution,
      program: typeof payload.program === 'string' ? sanitizeString(payload.program, 200) : cur.program,
      academicStage: typeof payload.academicStage === 'string' ? sanitizeString(payload.academicStage, 200) : cur.academicStage,
      longTermAim: typeof payload.longTermAim === 'string' ? sanitizeString(payload.longTermAim, 800) : cur.longTermAim,
      coreValues: Array.isArray(payload.coreValues) ? sanitizeStringArray(payload.coreValues) : cur.coreValues,
      characteristics: Array.isArray(payload.characteristics) ? sanitizeStringArray(payload.characteristics) : cur.characteristics,
      reflectiveNote: typeof payload.reflectiveNote === 'string' ? sanitizeString(payload.reflectiveNote, 800) : cur.reflectiveNote,
      reflectiveFrameworks: Array.isArray(payload.reflectiveFrameworks)
        ? sanitizeStringArray(payload.reflectiveFrameworks)
        : cur.reflectiveFrameworks,
      thinkingPreferences: Array.isArray(payload.thinkingPreferences)
        ? sanitizeStringArray(payload.thinkingPreferences)
        : cur.thinkingPreferences,
      decisionPrinciples: Array.isArray(payload.decisionPrinciples)
        ? sanitizeStringArray(payload.decisionPrinciples)
        : cur.decisionPrinciples,
      developmentPatternsToWatch: Array.isArray(payload.developmentPatternsToWatch)
        ? sanitizeStringArray(payload.developmentPatternsToWatch)
        : cur.developmentPatternsToWatch,
      patternSupportProtocol: Array.isArray(payload.patternSupportProtocol)
        ? sanitizeStringArray(payload.patternSupportProtocol)
        : cur.patternSupportProtocol,
      unrecordedDetails: Array.isArray(payload.unrecordedDetails)
        ? payload.unrecordedDetails
            .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
            .slice(0, 20)
            .map((item, idx) => ({
              id: sanitizeString(item.id, 60) || `detail_${idx}`,
              label: sanitizeString(item.label, 120) || 'Detail',
              value: sanitizeString(item.value, 600),
              note: sanitizeString(item.note, 300),
            }))
        : cur.unrecordedDetails,
    };
  } else if (sectionId === 'long_term_goals') {
    const cur = store.sections.long_term_goals;
    const rawIndicators =
      typeof payload.successIndicators === 'object' && payload.successIndicators !== null
        ? (payload.successIndicators as Record<string, unknown>)
        : {};
    store.sections.long_term_goals = {
      ...cur,
      meta: sanitizeGovernance(payload.meta, cur.meta),
      academicVision: Array.isArray(payload.academicVision) ? sanitizeStringArray(payload.academicVision) : cur.academicVision,
      targetGraduation: typeof payload.targetGraduation === 'string' ? sanitizeString(payload.targetGraduation, 200) : cur.targetGraduation,
      graduationCaveat: typeof payload.graduationCaveat === 'string' ? sanitizeString(payload.graduationCaveat, 400) : cur.graduationCaveat,
      careerVision: Array.isArray(payload.careerVision) ? sanitizeStringArray(payload.careerVision) : cur.careerVision,
      internshipTarget: typeof payload.internshipTarget === 'string' ? sanitizeString(payload.internshipTarget, 300) : cur.internshipTarget,
      internshipFocus: Array.isArray(payload.internshipFocus) ? sanitizeStringArray(payload.internshipFocus) : cur.internshipFocus,
      internshipCaveat: typeof payload.internshipCaveat === 'string' ? sanitizeString(payload.internshipCaveat, 400) : cur.internshipCaveat,
      successIndicators: {
        academic: Array.isArray(rawIndicators.academic) ? sanitizeStringArray(rawIndicators.academic) : cur.successIndicators.academic,
        technical: Array.isArray(rawIndicators.technical) ? sanitizeStringArray(rawIndicators.technical) : cur.successIndicators.technical,
        professional: Array.isArray(rawIndicators.professional) ? sanitizeStringArray(rawIndicators.professional) : cur.successIndicators.professional,
        personal: Array.isArray(rawIndicators.personal) ? sanitizeStringArray(rawIndicators.personal) : cur.successIndicators.personal,
      },
      evaluationCaveat: typeof payload.evaluationCaveat === 'string' ? sanitizeString(payload.evaluationCaveat, 600) : cur.evaluationCaveat,
    };
  } else if (sectionId === 'current_priorities') {
    const cur = store.sections.current_priorities;
    store.sections.current_priorities = {
      ...cur,
      meta: sanitizeGovernance(payload.meta, cur.meta),
      developmentYear: typeof payload.developmentYear === 'string' ? sanitizeString(payload.developmentYear, 20) : cur.developmentYear,
      priorities: Array.isArray(payload.priorities)
        ? payload.priorities
            .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
            .slice(0, 12)
            .map((item, idx) => ({
              id: sanitizeString(item.id, 60) || `priority_${idx + 1}`,
              rank: typeof item.rank === 'number' && Number.isFinite(item.rank) ? Math.max(1, Math.min(20, Math.round(item.rank))) : idx + 1,
              title: sanitizeString(item.title, 160) || `Priority ${idx + 1}`,
              summary: sanitizeString(item.summary, 600),
              focusAreas: sanitizeStringArray(item.focusAreas, 30, 200),
              guidanceNote: sanitizeString(item.guidanceNote, 400),
            }))
        : cur.priorities,
      implementationPriorities: Array.isArray(payload.implementationPriorities)
        ? sanitizeStringArray(payload.implementationPriorities)
        : cur.implementationPriorities,
    };
  } else if (sectionId === 'learning_preferences') {
    const cur = store.sections.learning_preferences;
    store.sections.learning_preferences = {
      ...cur,
      meta: sanitizeGovernance(payload.meta, cur.meta),
      preferredApproach: typeof payload.preferredApproach === 'string' ? sanitizeString(payload.preferredApproach, 400) : cur.preferredApproach,
      learningCycle: Array.isArray(payload.learningCycle) ? sanitizeStringArray(payload.learningCycle) : cur.learningCycle,
      teachingPreferences: Array.isArray(payload.teachingPreferences) ? sanitizeStringArray(payload.teachingPreferences) : cur.teachingPreferences,
      teachingCaveats: Array.isArray(payload.teachingCaveats) ? sanitizeStringArray(payload.teachingCaveats) : cur.teachingCaveats,
      technicalProtocol: Array.isArray(payload.technicalProtocol) ? sanitizeStringArray(payload.technicalProtocol) : cur.technicalProtocol,
      codeReviewCriteria: Array.isArray(payload.codeReviewCriteria) ? sanitizeStringArray(payload.codeReviewCriteria) : cur.codeReviewCriteria,
      codeReviewRule: typeof payload.codeReviewRule === 'string' ? sanitizeString(payload.codeReviewRule, 500) : cur.codeReviewRule,
    };
  } else if (sectionId === 'career_direction') {
    const cur = store.sections.career_direction;
    store.sections.career_direction = {
      ...cur,
      meta: sanitizeGovernance(payload.meta, cur.meta),
      primaryDirection: typeof payload.primaryDirection === 'string' ? sanitizeString(payload.primaryDirection, 300) : cur.primaryDirection,
      focusInterests: Array.isArray(payload.focusInterests) ? sanitizeStringArray(payload.focusInterests) : cur.focusInterests,
      internationalAmbition: typeof payload.internationalAmbition === 'string' ? sanitizeString(payload.internationalAmbition, 500) : cur.internationalAmbition,
      destinationOpenness: typeof payload.destinationOpenness === 'string' ? sanitizeString(payload.destinationOpenness, 500) : cur.destinationOpenness,
      readinessEvidenceNeeded: Array.isArray(payload.readinessEvidenceNeeded)
        ? sanitizeStringArray(payload.readinessEvidenceNeeded)
        : cur.readinessEvidenceNeeded,
      skillSelectionRule: typeof payload.skillSelectionRule === 'string' ? sanitizeString(payload.skillSelectionRule, 600) : cur.skillSelectionRule,
    };
  } else if (sectionId === 'interaction_and_rules') {
    const cur = store.sections.interaction_and_rules;
    store.sections.interaction_and_rules = {
      ...cur,
      meta: sanitizeGovernance(payload.meta, cur.meta),
      assistantRoles: Array.isArray(payload.assistantRoles) ? sanitizeStringArray(payload.assistantRoles) : cur.assistantRoles,
      roleBoundary: typeof payload.roleBoundary === 'string' ? sanitizeString(payload.roleBoundary, 500) : cur.roleBoundary,
      communicationDo: Array.isArray(payload.communicationDo) ? sanitizeStringArray(payload.communicationDo) : cur.communicationDo,
      communicationAvoid: Array.isArray(payload.communicationAvoid) ? sanitizeStringArray(payload.communicationAvoid) : cur.communicationAvoid,
      capacityCaveat: typeof payload.capacityCaveat === 'string' ? sanitizeString(payload.capacityCaveat, 400) : cur.capacityCaveat,
      operatingRules: Array.isArray(payload.operatingRules) ? sanitizeStringArray(payload.operatingRules) : cur.operatingRules,
      proactiveLimitation: typeof payload.proactiveLimitation === 'string' ? sanitizeString(payload.proactiveLimitation, 600) : cur.proactiveLimitation,
      dataIntegrityRules: Array.isArray(payload.dataIntegrityRules) ? sanitizeStringArray(payload.dataIntegrityRules) : cur.dataIntegrityRules,
      finalGuidingNote: typeof payload.finalGuidingNote === 'string' ? sanitizeString(payload.finalGuidingNote, 800) : cur.finalGuidingNote,
    };
  }

  store.documentMeta.lastModifiedAt = now;
  store.documentMeta.revisionNumber = nextRevision;
  writeJsonAtomic(CONTEXT_FILE, store);

  const sanitizedNote = sanitizeString(changeNote, 400);
  const statusLabel = store.sections[sectionId].meta.status === 'verified' ? 'Marked verified' : 'Saved for review';
  const geminiLabel = store.sections[sectionId].meta.includeInGemini ? 'Gemini context enabled' : 'Excluded from Gemini context';

  const revision = appendRevision({
    revisionNumber: nextRevision,
    timestamp: now,
    sectionId,
    sectionTitle: SECTION_LABELS[sectionId],
    action: 'update',
    summary: `Updated ${SECTION_LABELS[sectionId]} (${statusLabel} · ${geminiLabel}).`,
    note: sanitizedNote || undefined,
  });

  return { store, revision };
}

export function updateActiveMode(mode: WorkingModeId): { store: PersonalContextStore; revision: ContextRevisionEntry } {
  const store = loadContextStore();
  const now = new Date().toISOString();
  const nextRevision = store.documentMeta.revisionNumber + 1;
  const previousMode = store.activeMode;
  store.activeMode = mode;
  store.documentMeta.lastModifiedAt = now;
  store.documentMeta.revisionNumber = nextRevision;
  writeJsonAtomic(CONTEXT_FILE, store);

  const modeLabel =
    store.sections.interaction_and_rules.workingModes.find((m) => m.id === mode)?.label ?? mode;
  const prevLabel =
    store.sections.interaction_and_rules.workingModes.find((m) => m.id === previousMode)?.label ?? previousMode;

  const revision = appendRevision({
    revisionNumber: nextRevision,
    timestamp: now,
    sectionId: 'interaction_and_rules',
    sectionTitle: 'Working Mode',
    action: 'mode_change',
    summary: `Switched active working mode from ${prevLabel} to ${modeLabel}.`,
  });

  return { store, revision };
}

export function resetToInitialImport(): { store: PersonalContextStore; revision: ContextRevisionEntry } {
  const current = loadContextStore();
  const resetStore = createInitialContextStore();
  const now = new Date().toISOString();
  const nextRevision = current.documentMeta.revisionNumber + 1;
  resetStore.documentMeta.lastModifiedAt = now;
  resetStore.documentMeta.revisionNumber = nextRevision;
  writeJsonAtomic(CONTEXT_FILE, resetStore);

  const revision = appendRevision({
    revisionNumber: nextRevision,
    timestamp: now,
    sectionId: 'system',
    sectionTitle: 'System Reset',
    action: 'reset',
    summary: 'Restored structured profile to the initial PERSONAL_CONTEXT v1.0 import snapshot.',
  });

  return { store: resetStore, revision };
}

/**
 * Produces a concise, public-safe overview payload without exposing the raw
 * document or private reflective notes (e.g., personality references or
 * development patterns to monitor).
 */
export function buildPublicSummary(geminiConfigured: boolean): PublicSummaryResponse {
  const store = loadContextStore();
  const sectionIds: ContextSectionId[] = [
    'stable_profile',
    'long_term_goals',
    'current_priorities',
    'learning_preferences',
    'career_direction',
    'interaction_and_rules',
  ];

  return {
    projectName: 'BECOMING',
    importVersion: store.documentMeta.importVersion,
    sourceDate: store.documentMeta.sourceDate,
    lastModifiedAt: store.documentMeta.lastModifiedAt,
    revisionNumber: store.documentMeta.revisionNumber,
    activeMode: store.activeMode,
    availableModes: store.sections.interaction_and_rules.workingModes,
    academicStage: store.sections.stable_profile.academicStage,
    program: store.sections.stable_profile.program,
    institution: store.sections.stable_profile.institution,
    careerDirection: store.sections.career_direction.primaryDirection,
    targetGraduation: store.sections.long_term_goals.targetGraduation,
    internshipTarget: store.sections.long_term_goals.internshipTarget,
    priorityHeadlines: store.sections.current_priorities.priorities.map((p) => ({
      rank: p.rank,
      title: p.title,
      summary: p.summary,
    })),
    sectionStatuses: sectionIds.map((id) => ({
      id,
      title: SECTION_LABELS[id],
      status: store.sections[id].meta.status,
      includeInGemini: store.sections[id].meta.includeInGemini,
      isPrivateReflective: store.sections[id].meta.isPrivateReflective,
      lastReviewedAt: store.sections[id].meta.lastReviewedAt,
    })),
    integrationStatus: {
      geminiBackendConfigured: geminiConfigured,
      googleDocsConnected: false,
      googleSheetsConnected: false,
      googleCalendarConnected: false,
      proactiveSchedulerActive: false,
      multiUserAuthEnabled: false,
    },
    storageNotice: {
      mode: 'Local server-side JSON store (v1.0 initial import)',
      locationLabel: 'server/data/personal_context.json (outside public bundle)',
      rawDocumentExposed: false,
    },
  };
}
