import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.module';
import { OCCASIONS, occasionFit } from '../compatibility/occasions';
import { RULE_VERSION, outfitScore } from '../compatibility/engine';
import { Mode, generate } from '../compatibility/generate';
import { Weather, weatherEligible, weatherScore } from '../weather/suitability';
import { ExplanationService } from '../ai/explanation.service';
import { PersonalizationService } from '../personalization/personalization.service';
import { hexToLab, lch } from '../compatibility/color';
import { EItem } from '../compatibility/rules';

const CATS = ['top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessory'];
const toE = (r: any): EItem => ({ colorName: r.colorPrimary, id: r.id, name: r.name, category: r.category, colorHex: r.colorHex, pattern: r.pattern, material: r.material,
  fit: r.fit, style: r.style, formality: r.formality, warmth: r.warmth });

@Injectable()
export class OutfitsService {
  constructor(private prisma: PrismaService, private storage: StorageService, private explainer: ExplanationService, private personal: PersonalizationService) {}

  private rows(where: object) { return this.prisma.item.findMany({ where, include: { images: { take: 1 } } }); }

  private async card(r: any) {
    const img = r.images?.[0]; const key = img?.thumbnailUrl ?? img?.originalUrl;
    return { id: r.id, name: r.name, category: r.category, colorHex: r.colorHex, imageUrl: key ? await this.storage.signedUrl(key) : null };
  }
  private wheel(items: EItem[]) {
    return items.filter((i) => i.colorHex).map((i) => { const c = lch(hexToLab(i.colorHex!)); return { id: i.id, hex: i.colorHex, hue: Math.round(c.h), chroma: Math.round(c.C) }; });
  }
  /** Overall = compatibility 60%, occasion 20%, weather 20%, renormalized over whichever are present. */
  private publicScore(items: EItem[], occasion?: string, wx?: Weather) {
    const r = outfitScore(items);
    const range = occasion ? OCCASIONS[occasion] : undefined;
    const occ = range ? Math.round(items.reduce((s, i) => s + occasionFit(i, range), 0) / items.length) : null;
    const ws = wx ? weatherScore(items, wx) : null;
    const parts = [[r.compat, 0.6], ...(occ != null ? [[occ, 0.2]] : []), ...(ws ? [[ws.score, 0.2]] : [])];
    const overall = Math.round((parts.reduce((a, [v, w]) => a + v * w, 0) / parts.reduce((a, [, w]) => a + w, 0)) * 10) / 10;
    return { ...r, occasionFit: occ, weatherScore: ws, overall };
  }

  async generate(ws: string, uid: string, o: { occasion: string; perType: number; weather?: Weather }) {
    const rows = await this.rows({ workspaceId: ws, availability: 'clean', processingStatus: 'processed', category: { in: CATS } });
    const items = rows.map(toE), has = (c: string) => items.some((i) => i.category === c);
    const missing = [!(has('dress') || (has('top') && has('bottom'))) && 'a top and bottom (or a dress)', !has('shoes') && 'shoes'].filter(Boolean) as string[];
    if (missing.length) return { recommendations: [], missing, message: `Add ${missing.join(' and ')} to generate outfits.`, weather: o.weather ?? null };

    const pers = await this.personal.context(ws, uid, rows.map(toE));
    const range = OCCASIONS[o.occasion], byId = new Map(rows.map((r) => [r.id, r])), wx = o.weather;
    const run = (pool: EItem[]) => {
      const out: { mode: Mode; c: ReturnType<typeof generate>[number] }[] = [];
      for (const mode of (wx ? ['safe', 'bold', 'weather'] : ['safe', 'bold']) as Mode[])
        for (const c of generate(pool, { mode, range, count: o.perType, ...(pers.active ? { personal: pers.score, personalWeight: 0.15 } : {}), ...(wx ? { extra: (x: EItem[]) => weatherScore(x, wx).score, extraWeight: mode === 'weather' ? 0.65 : 0.3, ...(mode === 'weather' && wx.rainProb >= 0.4 ? { outerwear: 'required' as const } : {}) } : {}) }))
          out.push({ mode, c });
      return out;
    };
    let note: string | null = null;
    let picks = run(wx ? items.filter((i) => weatherEligible(i, wx)) : items);
    if (!picks.length && wx) { picks = run(items); if (picks.length) note = 'Few items suit this weather, so these are the best available.'; }

    const wxText = wx ? `${Math.round(wx.feelsLikeC)} degrees feels-like, ${wx.rainProb >= 0.4 ? 'rain likely' : 'dry'}, wind ${wx.windMs >= 8 ? 'strong' : 'light'}` : null;
    // Different goals can land on the same outfit (the safest is often also the best for the weather): show it once, with both labels.
    const merged: { mode: Mode; c: (typeof picks)[number]['c']; key: string; also: Mode[] }[] = [];
    for (const p of picks) { const key = p.c.items.map((i) => i.id).sort().join(); const hit = merged.find((m) => m.key === key); if (hit) hit.also.push(p.mode); else merged.push({ ...p, key, also: [] }); }
    const recommendations = await Promise.all(merged.map(async ({ mode, c, also }) => {
      const s = this.publicScore(c.items, o.occasion, wx);
      const text = await this.explainer.explain({ items: c.items.map((i) => ({ name: i.name, category: i.category })), occasion: o.occasion, weather: wxText,
        strengths: s.explanation.strengths, concerns: s.explanation.concerns, weatherNotes: s.weatherScore?.notes ?? [] });
      return { type: mode, also, items: await Promise.all(c.items.map((i) => this.card(byId.get(i.id)))), ...s, pairs: undefined,
        explanation: { ...s.explanation, summary: text ?? s.explanation.summary, source: text ? 'ai' : 'rules' } };
    }));
    return { recommendations, missing: [], weather: wx ?? null, personalized: pers.learned,
      message: recommendations.length ? note : 'No outfit fits this occasion with your available clothes. Try another occasion or add items.' };
  }

  async score(ws: string, itemIds: string[], occasion?: string, weather?: Weather) {
    const rows = await this.rows({ id: { in: itemIds }, workspaceId: ws });
    if (rows.length !== new Set(itemIds).size) throw new NotFoundException('Some items were not found.');
    const items = itemIds.map((id) => toE(rows.find((r) => r.id === id)));
    return { ...this.publicScore(items, occasion, weather), colors: this.wheel(items) };
  }

  /** Scores are always recomputed on the server; the client never supplies them. */
  async save(ws: string, uid: string, b: { itemIds: string[]; type: string; occasion?: string; name?: string; weather?: Weather }) {
    const rows = await this.rows({ id: { in: b.itemIds }, workspaceId: ws });
    if (rows.length !== new Set(b.itemIds).size) throw new BadRequestException('Some items are not in your wardrobe.');
    const items = b.itemIds.map((id) => toE(rows.find((r) => r.id === id)));
    const s = this.publicScore(items, b.occasion, b.weather);
    const outfit = await this.prisma.$transaction(async (tx) => {
      const o = await tx.outfit.create({ data: { workspaceId: ws, name: b.name ?? null, type: b.type, occasion: b.occasion ?? null,
        scores: { compat: s.compat, parts: s.parts, boldness: s.boldness, occasionFit: s.occasionFit, overall: s.overall, weather: s.weatherScore?.score ?? null, ruleVersion: RULE_VERSION } as any,
        explanation: s.explanation.summary,
        ...(b.weather ? { weather: b.weather as any } : {}),
        items: { create: items.map((i, n) => ({ itemId: i.id, role: i.category, position: n })) } } });
      for (const p of s.pairs) await tx.outfitEdge.upsert({ where: { workspaceId_itemAId_itemBId: { workspaceId: ws, itemAId: p.a, itemBId: p.b } },
        create: { workspaceId: ws, itemAId: p.a, itemBId: p.b, score: p.total, explanation: p.relation, ruleVersion: RULE_VERSION },
        update: { score: p.total, explanation: p.relation, ruleVersion: RULE_VERSION } });
      await tx.auditLog.create({ data: { actorId: uid, workspaceId: ws, action: 'outfit.save', resourceType: 'outfit', resourceId: o.id } });
      return o;
    });
    return { id: outfit.id };
  }

  async list(ws: string) {
    const os = await this.prisma.outfit.findMany({ where: { workspaceId: ws }, orderBy: { createdAt: 'desc' }, take: 50,
      include: { items: { orderBy: { position: 'asc' }, include: { item: { include: { images: { take: 1 } } } } } } });
    return Promise.all(os.map(async (o) => ({ id: o.id, name: o.name, type: o.type, occasion: o.occasion, favorite: o.favorite, scores: o.scores, explanation: o.explanation,
      items: await Promise.all(o.items.map((x) => this.card(x.item))) })));
  }
  async get(ws: string, id: string) { const o = (await this.list(ws)).find((x) => x.id === id); if (!o) throw new NotFoundException('Outfit not found.'); return o; }
  async favorite(ws: string, id: string) {
    const o = await this.prisma.outfit.findFirst({ where: { id, workspaceId: ws } }); if (!o) throw new NotFoundException('Outfit not found.');
    return this.prisma.outfit.update({ where: { id }, data: { favorite: !o.favorite }, select: { id: true, favorite: true } });
  }
  async remove(ws: string, id: string) {
    const r = await this.prisma.outfit.deleteMany({ where: { id, workspaceId: ws } }); if (!r.count) throw new NotFoundException('Outfit not found.'); return { ok: true };
  }
}
