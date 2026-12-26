import { Injectable } from '@nestjs/common';
import { anthropicMessagesUrl } from './anthropic';

const SYSTEM = `You write 2-3 sentence outfit explanations for a personal styling app.
Use ONLY the items, facts, strengths and concerns provided. Do not mention any numbers or scores. Do not invent items, brands, colors or fabrics. Plain text, no markdown.`;

export type ExplainInput = { items: { name: string; category: string }[]; occasion?: string; weather?: string | null; strengths: string[]; concerns: string[]; weatherNotes: string[] };

/** The model only phrases results. Scores come from the deterministic engine and are never passed back out of the model. */
@Injectable()
export class ExplanationService {
  async explain(i: ExplainInput): Promise<string | null> {
    if (!process.env.ANTHROPIC_API_KEY) return null;
    try {
      const res = await fetch(anthropicMessagesUrl(), {
        method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: process.env.EXPLAIN_MODEL ?? 'claude-haiku-5-5', max_tokens: 200, system: SYSTEM,
          messages: [{ role: 'user', content: JSON.stringify(i) }] }),
      });
      if (!res.ok) return null;
      const text = ((await res.json()).content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim();
      return !text || text.length > 600 || /\d/.test(text) ? null : text; // any digit means it invented or echoed a score: fall back to rules text
    } catch { return null; }
  }
}
