import { Injectable } from '@nestjs/common';

const COLLECTION = 'wardrobe_items';

@Injectable()
export class QdrantService {
  private ready = false;
  private base = process.env.QDRANT_URL ?? 'http://localhost:6333';

  private async req(path: string, method: string, body?: unknown, okStatuses: number[] = []) {
    const res = await fetch(this.base + path, {
      method, body: body ? JSON.stringify(body) : undefined,
      headers: { 'Content-Type': 'application/json', ...(process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {}) },
    });
    if (!res.ok && !okStatuses.includes(res.status)) throw new Error(`Qdrant ${method} ${path} -> ${res.status} ${await res.text()}`);
    return res;
  }

  /** Creates the collection with the dimension reported by the CLIP model; refuses to mix dimensions. */
  private creating?: Promise<void>;
  async ensure(dimension: number) {
    if (this.ready) return;
    // Two queue workers can arrive together on first use: share one creation attempt, and treat "already exists" (409) as success.
    this.creating ??= this.create(dimension).finally(() => { this.creating = undefined; });
    await this.creating;
  }
  private async create(dimension: number) {
    const r = await this.req(`/collections/${COLLECTION}`, 'GET', undefined, [404]);
    if (r.status === 404) {
      await this.req(`/collections/${COLLECTION}`, 'PUT', { vectors: { size: dimension, distance: 'Cosine' } }, [409]);
      await this.req(`/collections/${COLLECTION}/index`, 'PUT', { field_name: 'workspaceId', field_schema: 'keyword' }, [409]);
    } else {
      const size = (await r.json()).result?.config?.params?.vectors?.size;
      if (size !== dimension) throw new Error(`Qdrant collection has dimension ${size} but the model produces ${dimension}. Re-index with one model.`);
    }
    this.ready = true;
  }
  upsert(id: string, vector: number[], payload: Record<string, unknown>) {
    return this.req(`/collections/${COLLECTION}/points?wait=true`, 'PUT', { points: [{ id, vector, payload }] });
  }
  setPayload(id: string, payload: Record<string, unknown>) {
    return this.req(`/collections/${COLLECTION}/points/payload?wait=true`, 'POST', { payload, points: [id] });
  }
  /** Nearest neighbours inside one workspace. The workspace filter is mandatory, never optional. */
  async search(vector: number[], workspaceId: string, limit: number, category?: string): Promise<{ id: string; score: number }[]> {
    const must: unknown[] = [{ key: 'workspaceId', match: { value: workspaceId } }];
    if (category) must.push({ key: 'category', match: { value: category } });
    const r = await this.req(`/collections/${COLLECTION}/points/search`, 'POST', { vector, limit, filter: { must }, with_payload: false }, [404]);
    if (r.status === 404) return []; // nothing indexed yet
    return (await r.json()).result.map((h: any) => ({ id: String(h.id), score: h.score }));
  }
  deleteByWorkspace(workspaceId: string) {
    return this.req(`/collections/${COLLECTION}/points/delete?wait=true`, 'POST', { filter: { must: [{ key: 'workspaceId', match: { value: workspaceId } }] } }, [404]);
  }
  delete(id: string) { return this.req(`/collections/${COLLECTION}/points/delete?wait=true`, 'POST', { points: [id] }, [404]); }
}
