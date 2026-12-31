import { Injectable, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { Weather } from './suitability';

const FRESH_TTL = 600, LAST_TTL = 86_400, MAX_STALE_MIN = 180;
type Payload = { snapshot: Weather & { source: string; fetchedAt: string }; hourly: unknown[]; daily: unknown[]; fetchedAt: string };
const ageMin = (iso: string) => Math.round((Date.now() - new Date(iso).getTime()) / 60_000);

@Injectable()
export class WeatherService implements OnModuleInit {
  private redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false });
  onModuleInit() { this.redis.connect().catch(() => {}); } // the cache is optional; the app works without it
  private async cget(k: string): Promise<Payload | null> { try { const v = await this.redis.get(k); return v ? JSON.parse(v) : null; } catch { return null; } }
  private async cset(k: string, v: Payload, ttl: number) { try { await this.redis.set(k, JSON.stringify(v), 'EX', ttl); } catch { /* ignore */ } }

  async get(lat: number, lon: number) {
    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const fresh = await this.cget('wx:fresh:' + key);
    if (fresh) return { available: true, stale: false, ageMinutes: ageMin(fresh.fetchedAt), ...fresh };
    const apiKey = process.env.OPENWEATHER_API_KEY;
    if (!apiKey) return this.fallback(key, 'Weather is not configured on the server.');
    try {
      const p = await this.fetchApi(lat, lon, apiKey);
      await this.cset('wx:fresh:' + key, p, FRESH_TTL); await this.cset('wx:last:' + key, p, LAST_TTL);
      return { available: true, stale: false, ageMinutes: 0, ...p };
    } catch { return this.fallback(key, 'The weather service is unavailable.'); }
  }

  /** Last valid forecast, clearly marked stale. Beyond 3 hours it is treated as unavailable rather than passed off as current. */
  private async fallback(key: string, why: string) {
    const last = await this.cget('wx:last:' + key);
    if (last && ageMin(last.fetchedAt) <= MAX_STALE_MIN) return { available: true, stale: true, ageMinutes: ageMin(last.fetchedAt), ...last };
    return { available: false, stale: false, message: `${why} Enter conditions manually.` };
  }

  private async fetchApi(lat: number, lon: number, appid: string): Promise<Payload> {
    const url = `https://api.openweathermap.org/data/3.0/onecall?lat=${lat}&lon=${lon}&units=metric&exclude=minutely,alerts&appid=${appid}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`OpenWeather ${res.status}`);
    const j: any = await res.json(), fetchedAt = new Date().toISOString();
    const next6: any[] = j.hourly.slice(0, 6);
    return {
      fetchedAt,
      snapshot: { tempC: j.current.temp, feelsLikeC: j.current.feels_like, humidity: j.current.humidity, windMs: j.current.wind_speed, uv: j.current.uvi ?? 0,
        rainProb: Math.max(0, ...next6.map((h) => h.pop ?? 0)), condition: j.current.weather?.[0]?.main ?? '', source: 'api', fetchedAt },
      hourly: j.hourly.slice(0, 12).map((h: any) => ({ time: new Date(h.dt * 1000).toISOString(), tempC: h.temp, feelsLikeC: h.feels_like, rainProb: h.pop ?? 0, windMs: h.wind_speed })),
      daily: j.daily.slice(0, 5).map((d: any) => ({ date: new Date(d.dt * 1000).toISOString().slice(0, 10), minC: d.temp.min, maxC: d.temp.max, rainProb: d.pop ?? 0, condition: d.weather?.[0]?.main ?? '' })),
    };
  }

  async locations(q: string) {
    const appid = process.env.OPENWEATHER_API_KEY;
    if (!appid || q.trim().length < 2) return [];
    try {
      const res = await fetch(`https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(q)}&limit=5&appid=${appid}`, { signal: AbortSignal.timeout(5000) });
      return res.ok ? ((await res.json()) as any[]).map((l) => ({ name: l.name, state: l.state, country: l.country, lat: l.lat, lon: l.lon })) : [];
    } catch { return []; }
  }
}
