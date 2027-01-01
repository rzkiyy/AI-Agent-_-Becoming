import { DEFAULT_GEMINI_MODEL, getGeminiClient } from './gemini';
import type { ProgressLog, ProjectItem, WeeklyReview } from '../src/types/becoming';

export async function generateWeeklyWrapUpDraft(params: {
  weekStart: string;
  weekEnd: string;
  logs: ProgressLog[];
  projects: ProjectItem[];
}): Promise<Omit<WeeklyReview, 'id' | 'createdAt'>> {
  const { weekStart, weekEnd, logs, projects } = params;

  const logLines =
    logs.length > 0
      ? logs
          .map(
            (l) =>
              `- [${l.confirmedAt.slice(0, 10)}] (${l.category}) ${l.projectName} | Completed: ${l.completedActivity} | Remaining/Obstacles: ${l.obstaclesOrRemaining || 'None'} | Next: ${l.nextAction || 'None'}`
          )
          .join('\n')
      : '(Tidak ada progress log yang tercatat pada rentang minggu ini.)';

  const projectLines =
    projects.length > 0
      ? projects
          .filter((p) => p.status !== 'completed')
          .slice(0, 25)
          .map(
            (p) =>
              `- (${p.category}) ${p.name} | priority: ${p.priority} | status: ${p.status}${p.deadline ? ` | deadline: ${p.deadline}` : ''}${p.nextAction ? ` | next: ${p.nextAction}` : ''}`
          )
          .join('\n')
      : '(Tidak ada project aktif tercatat.)';

  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: DEFAULT_GEMINI_MODEL,
    input: [
      `Periode: ${weekStart} s.d. ${weekEnd}`,
      '',
      'Confirmed progress logs within this week:',
      logLines,
      '',
      'Currently active projects/courses:',
      projectLines,
    ].join('\n'),
    system_instruction: [
      'You create an honest Weekly Wrap-up for BECOMING in Indonesian.',
      'STRICT RULE: Summarize ONLY the confirmed progress logs provided above. Do NOT invent completed activities, achievements, grades, or tasks that are not explicitly listed.',
      'If a category has no logs this week, explicitly write "Belum ada log tercatat minggu ini."',
    ].join('\n'),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          activitiesCompleted: { type: 'string' },
          academicProgress: { type: 'string' },
          individualProgress: { type: 'string' },
          groupProgress: { type: 'string' },
          technicalDevelopment: { type: 'string' },
          unfinishedTasks: { type: 'string' },
          obstacles: { type: 'string' },
          nextWeekPriorities: { type: 'string' },
        },
        required: [
          'activitiesCompleted',
          'academicProgress',
          'individualProgress',
          'groupProgress',
          'technicalDevelopment',
          'unfinishedTasks',
          'obstacles',
          'nextWeekPriorities',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) throw new Error('Gemini mengembalikan ringkasan mingguan kosong.');
  const p = JSON.parse(text) as Record<string, unknown>;
  const str = (k: string) => (typeof p[k] === 'string' ? p[k].trim() : '');

  return {
    weekStart,
    weekEnd,
    activitiesCompleted: str('activitiesCompleted'),
    academicProgress: str('academicProgress'),
    individualProgress: str('individualProgress'),
    groupProgress: str('groupProgress'),
    technicalDevelopment: str('technicalDevelopment'),
    unfinishedTasks: str('unfinishedTasks'),
    obstacles: str('obstacles'),
    nextWeekPriorities: str('nextWeekPriorities'),
  };
}
