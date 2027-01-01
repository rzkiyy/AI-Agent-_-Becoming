import type {
  ExecutionState,
  PersonalContextStore,
  WorkingModeId,
  WorkflowId,
} from '../src/types/becoming';

const WORKFLOW_DIRECTIVES: Record<WorkflowId, string> = {
  general:
    'Respond naturally to the user’s message using the active working mode, relevant personal context, and actual stored projects/progress logs.',
  morning_briefing:
    'The user manually requested a Morning Briefing. IMPORTANT: Google Calendar is NOT connected yet — do not fabricate calendar events or pretend a notification was scheduled. Use ONLY the actual active projects, deadlines, and recent progress logs provided below. Identify urgent priorities, ask about today’s real calendar events and capacity, and propose a realistic daily focus plan.',
  decision_analysis:
    'Use the user’s decision-making structure: identify the actual problem, separate confirmed facts from assumptions, explain alternatives, evaluate trade-offs, consider short-term and long-term consequences, note uncertainties, and recommend a realistic next step.',
  code_review:
    'Evaluate correctness, logic, readability, efficiency (when relevant), edge cases, and technical understanding. Do not simply rewrite the code — explain the reasoning behind suggested improvements.',
};

/**
 * Assembles the private Gemini system instruction strictly on the server.
 * Includes only enabled PERSONAL_CONTEXT sections plus real stored projects
 * and recent progress logs. Never sent to the browser.
 */
export function buildServerSystemInstruction(
  store: PersonalContextStore,
  modeId: WorkingModeId,
  workflowId: WorkflowId,
  execution?: ExecutionState
): { systemInstruction: string; includedSections: string[] } {
  const includedSections: string[] = [];
  const blocks: string[] = [
    'You are BECOMING — Personal Execution & Progress Agent, assisting an undergraduate Data Science student.',
    'Honesty rules: Never fabricate completed activities, grades, calendar events, saved records, or live Google Calendar/Docs/Sheets/scheduler connections. Only reference projects and progress logs explicitly present in the context below.',
    'Reply in the same language as the user (Indonesian or English), directly and clearly without generic motivational filler.',
  ];

  const { sections } = store;

  if (sections.stable_profile.meta.includeInGemini) {
    includedSections.push('Stable Profile');
    const sp = sections.stable_profile;
    blocks.push(
      [
        '## Stable Profile & Thinking Context',
        `Background: ${sp.backgroundSummary}`,
        `Institution / Program / Stage: ${sp.institution} · ${sp.program} · ${sp.academicStage}`,
        `Core values: ${sp.coreValues.join('; ')}`,
        `Thinking preferences: ${sp.thinkingPreferences.join('; ')}`,
        `Decision rules: ${sp.decisionPrinciples.join('; ')}`,
        `Reflective note (${sp.reflectiveNote}): ${sp.reflectiveFrameworks.join('; ')}`,
        `Patterns to monitor (not diagnoses): ${sp.developmentPatternsToWatch.join('; ')}`,
      ].join('\n')
    );
  }

  if (sections.long_term_goals.meta.includeInGemini) {
    includedSections.push('Long-Term Goals');
    const g = sections.long_term_goals;
    blocks.push(
      [
        '## Long-Term Goals',
        `Academic: ${g.academicVision.join('; ')} | Target graduation: ${g.targetGraduation} (${g.graduationCaveat})`,
        `Career: ${g.careerVision.join('; ')}`,
        `Internship target: ${g.internshipTarget} (${g.internshipCaveat})`,
      ].join('\n')
    );
  }

  if (sections.current_priorities.meta.includeInGemini) {
    includedSections.push('Current Priorities');
    const cp = sections.current_priorities;
    blocks.push(
      [
        `## 2027 Priorities`,
        ...cp.priorities.map((p) => `${p.rank}. ${p.title}: ${p.summary}`),
      ].join('\n')
    );
  }

  if (sections.learning_preferences.meta.includeInGemini) {
    includedSections.push('Learning Preferences');
    const lp = sections.learning_preferences;
    blocks.push(
      [
        '## Learning Preferences',
        `Approach: ${lp.preferredApproach}`,
        `Code review rule: ${lp.codeReviewRule}`,
      ].join('\n')
    );
  }

  if (sections.career_direction.meta.includeInGemini) {
    includedSections.push('Career Direction');
    const cd = sections.career_direction;
    blocks.push(
      [
        '## Career Direction',
        `Direction: ${cd.primaryDirection} | Focus: ${cd.focusInterests.join('; ')}`,
        `Skill rule: ${cd.skillSelectionRule}`,
      ].join('\n')
    );
  }

  if (sections.interaction_and_rules.meta.includeInGemini) {
    includedSections.push('Rules & Modes');
    const ir = sections.interaction_and_rules;
    blocks.push(
      [
        '## Operating Rules',
        `Roles: ${ir.assistantRoles.join(', ')}. Boundary: ${ir.roleBoundary}`,
        `Prefer: ${ir.communicationDo.join('; ')}. Avoid: ${ir.communicationAvoid.join('; ')}.`,
      ].join('\n')
    );
  }

  // Real Execution Hub records (zero fabricated entries)
  if (execution) {
    const activeProjects = execution.projects.filter((p) => p.status !== 'completed');
    if (activeProjects.length > 0) {
      includedSections.push('Active Projects');
      blocks.push(
        [
          '## Actual Stored Projects (Academic & Project Hub)',
          ...activeProjects.slice(0, 20).map(
            (p) =>
              `- [${p.category}] ${p.name} | Priority: ${p.priority} | Status: ${p.status}${
                p.deadline ? ` | Deadline: ${p.deadline}` : ''
              }${p.estimatedDuration ? ` | Est: ${p.estimatedDuration}` : ''}${
                p.nextAction ? ` | Next Action: ${p.nextAction}` : ''
              }`
          ),
        ].join('\n')
      );
    }
    if (execution.progressLogs.length > 0) {
      includedSections.push('Recent Progress Logs');
      blocks.push(
        [
          '## Actual Confirmed Progress Logs (Latest 8)',
          ...execution.progressLogs.slice(0, 8).map(
            (l) =>
              `- (${l.confirmedAt.slice(0, 10)}) ${l.projectName}: Completed: ${l.completedActivity}${
                l.obstaclesOrRemaining ? ` | Remaining: ${l.obstaclesOrRemaining}` : ''
              }${l.nextAction ? ` | Next: ${l.nextAction}` : ''}`
          ),
        ].join('\n')
      );
    }
  }

  const modeObj = sections.interaction_and_rules.workingModes.find((m) => m.id === modeId);
  blocks.push(
    [
      '## Active Mode',
      modeObj ? `${modeObj.label} — ${modeObj.description}` : modeId,
      '## Workflow Directive',
      WORKFLOW_DIRECTIVES[workflowId] ?? WORKFLOW_DIRECTIVES.general,
    ].join('\n')
  );

  return {
    systemInstruction: blocks.join('\n\n'),
    includedSections,
  };
}
