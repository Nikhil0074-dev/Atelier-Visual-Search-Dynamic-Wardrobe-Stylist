import { Injectable } from '@nestjs/common';
import { anthropicMessagesUrl } from './anthropic';
import { Extraction, ExtractionSchema } from '../items/item.schema';

const SYSTEM = `You catalog a single clothing item from a photo with its background removed.
Reply with ONE JSON object and nothing else, with exactly these keys:
name (short, e.g. "navy wool sweater"), category (top|bottom|dress|outerwear|shoes|accessory), subcategory, 
color {primary, secondary[], hex "#RRGGBB"}, pattern (solid|striped|floral|plaid|polka|graphic|checkered|other),
material[], fit, style[], season[] (spring|summer|autumn|winter, at least one), formality (integer 1-10: gym shorts 1, tee 3, chinos 5, blazer 8, suit 9),
warmth (integer 1-10), confidence (0-1, your honest certainty overall), brand (string or null).
Rules: fabric cannot be known from a photo alone, so return material [] unless the texture makes it obvious. 
brand must be null unless a logo or label is clearly legible. Never invent details.`;

@Injectable()
export class ExtractionService {
  async extract(png: Buffer, hint?: { hex: string; name: string }): Promise<Extraction> {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
    let last: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await this.call(png, hint, attempt > 0 ? 'Your previous reply was invalid. Return ONLY valid JSON.' : '');
        return ExtractionSchema.parse(JSON.parse(text.replace(/^```(?:json)?|```$/g, '').trim()));
      } catch (e) { last = e; }
    }
    throw last;
  }

  private async call(png: Buffer, hint: { hex: string; name: string } | undefined, extra: string) {
    const res = await fetch(anthropicMessagesUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.VISION_MODEL ?? 'claude-sonnet-5-5', max_tokens: 800, system: SYSTEM,
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } },
          { type: 'text', text: `Catalog this item. ${hint ? `Measured dominant color: ${hint.name} ${hint.hex}.` : ''} ${extra}` },
        ] }],
      }),
    });
    if (!res.ok) throw new Error(`Vision API ${res.status}`);
    const body = await res.json();
    return body.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
  }
}
