export type ContextSectionId =
  | 'stable_profile'
  | 'long_term_goals'
  | 'current_priorities'
  | 'learning_preferences'
  | 'career_direction'
  | 'interaction_and_rules';

export type WorkingModeId =
  | 'normal_growth'
  | 'busy_academic'
  | 'low_capacity'
  | 'opportunity';

export type WorkflowId =
  | 'general'
  | 'morning_briefing'
  | 'decision_analysis'
  | 'code_review';

export type VerificationStatus = 'needs_review' | 'verified';

export interface PriorityEntry {
  id: string;
  rank: number;
  title: string;
  summary: string;
  focusAreas: string[];
  guidanceNote: string;
}

export interface UnrecordedField {
  id: string;
  label: string;
  value: string;
  note: string;
}

export interface SectionGovernance {
  status: VerificationStatus;
  includeInGemini: boolean;
  isPrivateReflective: boolean;
  lastReviewedAt: string | null;
  reviewNote: string;
}

export interface StableProfileSection {
  meta: SectionGovernance;
  backgroundSummary: string;
  institution: string;
  program: string;
  academicStage: string;
  coreValues: string[];
  longTermAim: string;
  characteristics: string[];
  reflectiveNote: string;
  reflectiveFrameworks: string[];
  thinkingPreferences: string[];
  decisionPrinciples: string[];
  developmentPatternsToWatch: string[];
  patternSupportProtocol: string[];
  unrecordedDetails: UnrecordedField[];
}

export interface LongTermGoalsSection {
  meta: SectionGovernance;
  academicVision: string[];
  targetGraduation: string;
  graduationCaveat: string;
  careerVision: string[];
  internshipTarget: string;
  internshipFocus: string[];
  internshipCaveat: string;
  successIndicators: {
    academic: string[];
    technical: string[];
    professional: string[];
    personal: string[];
  };
  evaluationCaveat: string;
}

export interface CurrentPrioritiesSection {
  meta: SectionGovernance;
  developmentYear: string;
  priorities: PriorityEntry[];
  implementationPriorities: string[];
}

export interface LearningPreferencesSection {
  meta: SectionGovernance;
  preferredApproach: string;
  learningCycle: string[];
  teachingPreferences: string[];
  teachingCaveats: string[];
  technicalProtocol: string[];
  codeReviewCriteria: string[];
  codeReviewRule: string;
}

export interface CareerDirectionSection {
  meta: SectionGovernance;
  primaryDirection: string;
  focusInterests: string[];
  internationalAmbition: string;
  destinationOpenness: string;
  readinessEvidenceNeeded: string[];
  skillSelectionRule: string;
}

export interface WorkingModeDefinition {
  id: WorkingModeId;
  label: string;
  description: string;
}

export interface ProactiveWorkflowDefinition {
  id: WorkflowId;
  label: string;
  steps: string[];
  requiresLiveTrigger: boolean;
}

export interface InteractionAndRulesSection {
  meta: SectionGovernance;
  assistantRoles: string[];
  roleBoundary: string;
  communicationDo: string[];
  communicationAvoid: string[];
  workingModes: WorkingModeDefinition[];
  capacityCaveat: string;
  operatingRules: string[];
  proactiveWorkflows: ProactiveWorkflowDefinition[];
  proactiveLimitation: string;
  dataInfrastructurePlan: {
    tool: string;
    role: string;
    connectionStatus: 'not_connected';
  }[];
  dataIntegrityRules: string[];
  finalGuidingNote: string;
}

export interface PersonalContextStore {
  documentMeta: {
    projectName: string;
    sourceDocumentName: string;
    importVersion: string;
    sourceDate: string;
    importType: 'initial_manual_import';
    status: string;
    lastModifiedAt: string;
    revisionNumber: number;
  };
  activeMode: WorkingModeId;
  sections: {
    stable_profile: StableProfileSection;
    long_term_goals: LongTermGoalsSection;
    current_priorities: CurrentPrioritiesSection;
    learning_preferences: LearningPreferencesSection;
    career_direction: CareerDirectionSection;
    interaction_and_rules: InteractionAndRulesSection;
  };
}

export interface ContextRevisionEntry {
  id: string;
  revisionNumber: number;
  timestamp: string;
  sectionId: ContextSectionId | 'system';
  sectionTitle: string;
  action: 'initial_import' | 'update' | 'mode_change' | 'reset';
  summary: string;
  note?: string;
}

export interface PublicSummaryResponse {
  projectName: string;
  importVersion: string;
  sourceDate: string;
  lastModifiedAt: string;
  revisionNumber: number;
  activeMode: WorkingModeId;
  availableModes: WorkingModeDefinition[];
  academicStage: string;
  program: string;
  institution: string;
  careerDirection: string;
  targetGraduation: string;
  internshipTarget: string;
  priorityHeadlines: { rank: number; title: string; summary: string }[];
  sectionStatuses: {
    id: ContextSectionId;
    title: string;
    status: VerificationStatus;
    includeInGemini: boolean;
    isPrivateReflective: boolean;
    lastReviewedAt: string | null;
  }[];
  integrationStatus: {
    geminiBackendConfigured: boolean;
    googleDocsConnected: boolean;
    googleSheetsConnected: boolean;
    googleCalendarConnected: boolean;
    proactiveSchedulerActive: boolean;
    multiUserAuthEnabled: boolean;
  };
  storageNotice: {
    mode: string;
    locationLabel: string;
    rawDocumentExposed: false;
  };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  meta?: {
    mode: WorkingModeId;
    workflow: WorkflowId;
    includedSections: string[];
    model: string;
  };
}

export interface GroundingMeta {
  mode: WorkingModeId;
  workflow: WorkflowId;
  includedSections: string[];
  model: string;
}

export const SECTION_LABELS: Record<ContextSectionId, string> = {
  stable_profile: 'Stable Profile',
  long_term_goals: 'Long-Term Goals',
  current_priorities: 'Current Priorities',
  learning_preferences: 'Learning Preferences',
  career_direction: 'Career Direction',
  interaction_and_rules: 'Rules & Modes',
};

// --- Tahap 1: Execution & Progress Agent Types ---

export type ProjectCategory = 'course' | 'individual' | 'group' | 'reading';
export type ProjectPriority = 'high' | 'medium' | 'low';
export type ProjectStatus = 'planned' | 'active' | 'on_hold' | 'completed';

export const PROJECT_CATEGORY_LABELS: Record<ProjectCategory, string> = {
  course: 'University Courses',
  individual: 'Individual Projects',
  group: 'Group Projects',
  reading: 'Reading & Knowledge',
};

export interface CourseAssignment {
  id: string;
  title: string;
  deadline: string;
  status: 'open' | 'submitted' | 'completed';
}

export interface ProjectItem {
  id: string;
  name: string;
  category: ProjectCategory;
  description: string;
  goal: string;
  priority: ProjectPriority;
  status: ProjectStatus;
  deadline: string; // YYYY-MM-DD or ''
  estimatedDuration: string; // e.g., "2h" or "45m" or ''
  nextAction: string;
  // Category-specific optional metadata
  courseReferences: string;
  assignments: CourseAssignment[];
  groupMembersRoles: string;
  authorOrSource: string;
  readingProgress: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProgressLog {
  id: string;
  projectId: string | null;
  projectName: string;
  category: ProjectCategory | 'general';
  rawInput: string;
  completedActivity: string;
  obstaclesOrRemaining: string;
  nextAction: string;
  summary: string;
  createdAt: string;
  confirmedAt: string;
}

export interface ParsedProgressDraft {
  matchedProjectId: string | null;
  suggestedProjectName: string;
  suggestedCategory: ProjectCategory | 'general';
  completedActivity: string;
  obstaclesOrRemaining: string;
  nextAction: string;
  summary: string;
  note: string;
}

export interface ExecutionState {
  projects: ProjectItem[];
  progressLogs: ProgressLog[];
  storageMode: 'local_json' | 'google_sheets';
}

// --- Google Sheets (BECOMING_DATABASE) Types ---

export const REQUIRED_SHEET_TABS = [
  'PERSONAL_PROFILE',
  'ACADEMIC_TRACKER',
  'TECHNICAL_PROGRESS',
  'PROJECT_TRACKER',
  'FINANCIAL_TRACKER',
  'WEEKLY_REVIEW',
  'READING_PROGRESS',
  'DAILY_INSIGHTS',
] as const;

export type RequiredSheetTab = (typeof REQUIRED_SHEET_TABS)[number];

export interface SheetTabStatus {
  title: RequiredSheetTab;
  exists: boolean;
  sheetId: number | null;
  expectedHeaders: string[];
  actualHeaders: string[];
  hasEmptyHeaderRow: boolean;
  missingHeaders: string[];
}

export interface SheetsConnectionMeta {
  connected: boolean;
  spreadsheetId: string | null;
  spreadsheetName: string | null;
  connectedAt: string | null;
  lastVerifiedAt: string | null;
}

export interface SheetsInspectionResult {
  spreadsheetId: string;
  spreadsheetName: string;
  allTabsPresent: boolean;
  presentTabs: RequiredSheetTab[];
  missingTabs: RequiredSheetTab[];
  tabs: SheetTabStatus[];
  checkedAt: string;
}

export type ReadingType = 'book' | 'article' | 'research_paper' | 'other';

export interface ReadingEntry {
  id: string;
  title: string;
  author: string;
  type: ReadingType;
  currentProgress: string;
  lastReadingDate: string; // YYYY-MM-DD or ''
  status: ProjectStatus;
  notes: string;
  keyTakeaways: string;
  goal: string;
  createdAt: string;
  updatedAt: string;
}

export interface DailyInsight {
  id: string;
  title: string;
  category: string;
  tags: string; // comma-separated
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyReview {
  id: string;
  weekStart: string; // YYYY-MM-DD
  weekEnd: string; // YYYY-MM-DD
  activitiesCompleted: string;
  academicProgress: string;
  individualProgress: string;
  groupProgress: string;
  technicalDevelopment: string;
  unfinishedTasks: string;
  obstacles: string;
  nextWeekPriorities: string;
  createdAt: string;
}

export interface SheetsWorkspaceData {
  spreadsheetId: string;
  spreadsheetName: string;
  missingTabs: RequiredSheetTab[];
  projects: ProjectItem[];
  progressLogs: ProgressLog[];
  readings: ReadingEntry[];
  insights: DailyInsight[];
  weeklyReviews: WeeklyReview[];
  fetchedAt: string;
}

