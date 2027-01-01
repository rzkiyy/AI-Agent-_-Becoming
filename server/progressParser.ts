import { DEFAULT_GEMINI_MODEL, getGeminiClient } from './gemini';
import type { ParsedProgressDraft, ProjectCategory, ProjectItem } from '../src/types/becoming';

const VALID_CATEGORIES = new Set<string>(['course', 'individual', 'group', 'reading', 'general']);

export async function parseProgressWithGemini(
  rawInput: string,
  projects: ProjectItem[]
): Promise<ParsedProgressDraft> {
  const projectListText =
    projects.length > 0
      ? projects
          .map(
            (p) =>
              `- id: "${p.id}" | name: "${p.name}" | category: "${p.category}" | status: "${p.status}" | nextAction: "${p.nextAction}"`
          )
          .join('\n')
      : '(Belum ada project tersimpan.)';

  const systemInstruction = [
    'You are the Quick Progress Logger parser for BECOMING.',
    'Extract a structured progress draft from the user’s natural-language update (Indonesian or English).',
    'Match matchedProjectId ONLY to an exact id from the provided project list if genuinely relevant; otherwise return "".',
    'Do NOT invent completed tasks or facts not mentioned by the user.',
    'Write concise, clear values in the same language as the user.',
    'If the user mentioned remaining work or obstacles, infer one realistic nextAction based directly on what remains.',
  ].join('\n');

  const input = [
    'Existing projects in user database:',
    projectListText,
    '',
    'User progress update:',
    rawInput,
  ].join('\n');

  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: DEFAULT_GEMINI_MODEL,
    input,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          matchedProjectId: {
            type: 'string',
            description: 'Exact project id from the provided list, or empty string if none matches.',
          },
          suggestedProjectName: {
            type: 'string',
            description: 'Name of the project discussed, inferred concisely from the user message or matched project.',
          },
          suggestedCategory: {
            type: 'string',
            enum: ['course', 'individual', 'group', 'reading', 'general'],
          },
          completedActivity: {
            type: 'string',
            description: 'What the user actually finished.',
          },
          obstaclesOrRemaining: {
            type: 'string',
            description: 'Remaining work, blockers, or checks still needed. Empty string if none mentioned.',
          },
          nextAction: {
            type: 'string',
            description: 'Concrete next step derived from remaining work.',
          },
          summary: {
            type: 'string',
            description: 'One concise sentence summarizing this progress entry.',
          },
          note: {
            type: 'string',
            description: 'Short clarification note if project match is uncertain or missing.',
          },
        },
        required: [
          'matchedProjectId',
          'suggestedProjectName',
          'suggestedCategory',
          'completedActivity',
          'obstaclesOrRemaining',
          'nextAction',
          'summary',
          'note',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty structured extraction.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('Failed to parse structured extraction JSON from Gemini.');
  }

  const rawMatchId = typeof parsed.matchedProjectId === 'string' ? parsed.matchedProjectId.trim() : '';
  const validMatch = projects.find((p) => p.id === rawMatchId) ?? null;

  const rawCat = typeof parsed.suggestedCategory === 'string' ? parsed.suggestedCategory.trim() : 'general';
  const suggestedCategory: ProjectCategory | 'general' = validMatch
    ? validMatch.category
    : VALID_CATEGORIES.has(rawCat)
    ? (rawCat as ProjectCategory | 'general')
    : 'general';

  return {
    matchedProjectId: validMatch ? validMatch.id : null,
    suggestedProjectName: validMatch
      ? validMatch.name
      : typeof parsed.suggestedProjectName === 'string' && parsed.suggestedProjectName.trim()
      ? parsed.suggestedProjectName.trim()
      : 'General',
    suggestedCategory,
    completedActivity: typeof parsed.completedActivity === 'string' ? parsed.completedActivity.trim() : '',
    obstaclesOrRemaining:
      typeof parsed.obstaclesOrRemaining === 'string' ? parsed.obstaclesOrRemaining.trim() : '',
    nextAction: typeof parsed.nextAction === 'string' ? parsed.nextAction.trim() : '',
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : rawInput.slice(0, 200),
    note: typeof parsed.note === 'string' ? parsed.note.trim() : '',
  };
}
