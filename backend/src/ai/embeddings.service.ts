import { Injectable } from '@nestjs/common';
import { QdrantService } from './qdrant.service';

export type Embedding = { model: string; pretrained: string; dimension: number; vector: number[] };
export type DominantColor = { hex: string; name: string; share: number };

@Injectable()
export class EmbeddingsService {
  constructor(private qdrant: QdrantService) {}

  private async postImage<T>(path: string, png: Buffer): Promise<T> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(png)]), 'item.png');
    const res = await fetch(process.env.AI_SERVICE_URL + path, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`AI service ${path} -> ${res.status}`);
    return res.json();
  }
  /** Re-encodes a photo without metadata (EXIF/GPS), orientation applied, longest side 1600px. */
  async sanitize(buf: Buffer): Promise<Buffer> {
    const form = new FormData(); form.append('file', new Blob([new Uint8Array(buf)]), 'photo');
    const res = await fetch(process.env.AI_SERVICE_URL + '/sanitize', { method: 'POST', body: form });
    if (!res.ok) throw new Error(`AI service /sanitize -> ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  /** The region of a photo (fractions of its width and height) as a metadata-free JPEG. */
  async cropPhoto(buf: Buffer, b: { x: number; y: number; w: number; h: number }): Promise<Buffer> {
    const form = new FormData(); form.append('file', new Blob([new Uint8Array(buf)]), 'photo');
    for (const [k, v] of Object.entries(b)) form.append(k, String(v));
    const res = await fetch(process.env.AI_SERVICE_URL + '/crop', { method: 'POST', body: form });
    if (!res.ok) throw new Error(`AI service /crop -> ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  detect(buf: Buffer) { return this.postImage<{ ok: boolean; reason?: string; boxes: { x: number; y: number; w: number; h: number }[] }>('/detect', buf); }
  segment(buf: Buffer) { return this.postImage<{ ok: boolean; processed?: string; reason?: string }>('/process', buf); }
  async embedText(text: string): Promise<Embedding> {
    const res = await fetch(process.env.AI_SERVICE_URL + '/embed/text', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    if (!res.ok) throw new Error(`AI service /embed/text -> ${res.status}`);
    return res.json();
  }
  embedImage(png: Buffer) { return this.postImage<Embedding>('/embed/image', png); }
  async colors(png: Buffer) { return (await this.postImage<{ colors: DominantColor[] }>('/color', png)).colors; }

  async index(item: any, e: Embedding) {
    await this.qdrant.ensure(e.dimension);
    await this.qdrant.upsert(item.id, e.vector, this.payload(item));
  }
  syncPayload(item: any) { return this.qdrant.setPayload(item.id, this.payload(item)); }
  deletePoint(id: string) { return this.qdrant.delete(id); }

  private payload(i: any) {
    return { itemId: i.id, workspaceId: i.workspaceId, category: i.category, subcategory: i.subcategory, color: i.colorPrimary,
      pattern: i.pattern, material: i.material, formality: i.formality, warmth: i.warmth, season: i.season };
  }
}
