import { Injectable } from '@nestjs/common';
import { anthropicMessagesUrl } from './anthropic';

@Injectable()
export class LlmService {
  get enabled() { return !!process.env.ANTHROPIC_API_KEY; }
  async text(system: string, content: string, model: string, maxTokens = 500): Promise<string | null> {
    if (!this.enabled) return null;
    try {
      const res = await fetch(anthropicMessagesUrl(), {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: 'user', content }] }),
      });
      if (!res.ok) return null;
      return ((await res.json()).content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim() || null;
    } catch { return null; }
  }
}
