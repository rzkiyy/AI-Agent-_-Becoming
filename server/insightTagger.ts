import { DEFAULT_GEMINI_MODEL, getGeminiClient } from './gemini';

export async function suggestInsightMetadata(content: string): Promise<{
  title: string;
  category: string;
  tags: string;
}> {
  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: DEFAULT_GEMINI_MODEL,
    input: `User Daily Insight:\n${content.slice(0, 3000)}`,
    system_instruction: [
      'Generate concise metadata for the user’s personal Daily Insight.',
      'Keep the exact language of the user (Indonesian or English).',
      'Do NOT rewrite or invent facts outside the text.',
    ].join('\n'),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short 3-7 word title.' },
          category: { type: 'string', description: 'One concise category (e.g. Learning, Technical, Career, Mindset, Research, Productivity).' },
          tags: { type: 'string', description: '3-5 comma-separated short tags.' },
        },
        required: ['title', 'category', 'tags'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) throw new Error('Gemini tidak mengembalikan saran metadata.');
  const parsed = JSON.parse(text) as Record<string, unknown>;
  return {
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 140) : 'Untitled Insight',
    category: typeof parsed.category === 'string' && parsed.category.trim() ? parsed.category.trim().slice(0, 60) : 'Reflection',
    tags: typeof parsed.tags === 'string' ? parsed.tags.trim().slice(0, 240) : '',
  };
}
