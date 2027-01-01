/**
 * A local stand-in for the Anthropic Messages API, for testing how Atelier uses it without a key.
 * It enforces the request rules that matter (headers, model, max_tokens, message and image block shape) and answers
 * the way a real model sometimes does: valid JSON, prose instead of JSON, an out-of-schema value, fenced JSON, digits where none are allowed.
 */
import http from 'node:http';

export const state = { down: false, log: [] as { kind: string; model: string; hasImage: boolean; text: string; system: string }[] };
const FIXTURE_COLORS: Record<string, [number, number, number]> = { navy: [27, 42, 73], white: [241, 239, 233], olive: [107, 107, 47], grey: [138, 141, 144], brown: [107, 66, 38], beige: [216, 195, 165] };
const nearest = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Object.entries(FIXTURE_COLORS).sort((x, y) => d(x[1]) - d(y[1]))[0][0]; function d(c: number[]) { return (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2; } };
const item = (o: any) => JSON.stringify({ subcategory: 'basic', color: { primary: 'x', secondary: [], hex: '#FF0000' /* deliberately wrong: measured color must win */ }, pattern: 'solid', material: [], fit: 'regular', style: ['casual'], season: ['autumn'], formality: 5, warmth: 5, confidence: 0.9, brand: null, ...o });
const CASES: Record<string, (retry: boolean) => string> = {
  navy: () => item({ name: 'navy wool sweater', category: 'top', material: ['wool'], warmth: 7 }),
  olive: (retry) => (retry ? item({ name: 'olive chinos', category: 'bottom' }) : 'Sure! Here is the JSON you asked for, I hope it helps.'),
  white: () => 'I cannot determine this item from the photo.',
  brown: (retry) => (retry ? item({ name: 'brown loafers', category: 'shoes', formality: 6 }) : item({ name: 'brown loafers', category: 'footwear' })),
  grey: () => '```json\n' + item({ name: 'grey trousers', category: 'bottom', formality: 6 }) + '\n```',
  beige: () => item({ name: 'beige trench', category: 'outerwear', formality: 6 }),
};

export function startFake(port = 4100): Promise<http.Server> {
  return new Promise((ok) => {
    const server = http.createServer((req, res) => {
      let raw = ''; req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const send = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
        const err = (code: number, message: string) => send(code, { type: 'error', error: { type: 'invalid_request_error', message } });
        if (req.method !== 'POST' || !req.url?.endsWith('/v1/messages')) return err(404, 'not found');
        if (req.headers['x-api-key'] !== 'fake') return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
        if (!req.headers['anthropic-version']) return err(400, 'anthropic-version header is required');
        if (state.down) return send(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
        let b: any; try { b = JSON.parse(raw); } catch { return err(400, 'invalid JSON'); }
        if (typeof b.model !== 'string' || !Number.isInteger(b.max_tokens) || b.max_tokens < 1) return err(400, 'model and max_tokens are required');
        if (!Array.isArray(b.messages) || b.messages[0]?.role !== 'user') return err(400, 'messages must start with a user turn');
        const blocks = typeof b.messages[0].content === 'string' ? [{ type: 'text', text: b.messages[0].content }] : b.messages[0].content;
        for (const x of blocks) if (x.type === 'image' && !(x.source?.type === 'base64' && /^image\/(png|jpeg|webp|gif)$/.test(x.source.media_type) && x.source.data?.length > 100)) return err(400, 'invalid image block');
        const text = blocks.filter((x: any) => x.type === 'text').map((x: any) => x.text).join('\n'), system: string = b.system ?? '';
        const reply = (t: string) => send(200, { id: 'msg_fake', type: 'message', role: 'assistant', model: b.model, content: [{ type: 'text', text: t }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } });
        const kind = system.startsWith('You catalog') ? 'vision' : system.startsWith('You write 2-3') ? 'explain' : system.startsWith('You are the voice') ? 'stylist' : 'other';
        state.log.push({ kind, model: b.model, hasImage: blocks.some((x: any) => x.type === 'image'), text, system });
        if (kind === 'vision') { const hex = /#[0-9A-Fa-f]{6}/.exec(text)?.[0] ?? '#000000'; return reply(CASES[nearest(hex)](/invalid/i.test(text))); }
        if (kind === 'explain') { const j = JSON.parse(text); return reply(j.occasion === 'brunch' ? 'This outfit scores 92 out of 100.' : 'A calm, balanced outfit that suits the day.'); }
        if (kind === 'stylist') {
          const j = JSON.parse(text), ids: string[] = (j.outfit_options?.[0]?.itemIds ?? j.wardrobe_items?.map((w: any) => w.id) ?? []).slice(0, 2);
          if (/rainy/i.test(j.user_message)) return reply(JSON.stringify({ reply: 'Try the first look. It scores 95 today.', itemIds: ids }));
          return reply(JSON.stringify({ reply: 'Try the first option for a relaxed day.', itemIds: [...ids, 'not-a-real-id', '00000000-0000-4000-8000-000000000000'] }));
        }
        return reply('OK');
      });
    }).listen(port, () => ok(server));
  });
}
