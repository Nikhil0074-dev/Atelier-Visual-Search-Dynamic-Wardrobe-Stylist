/** Fail fast on bad configuration instead of failing mysteriously at the first request. */
export function validateEnv(env: Record<string, string | undefined>): string[] {
  const errs: string[] = [], prod = env.NODE_ENV === 'production';
  for (const k of ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'QDRANT_URL', 'AI_SERVICE_URL', 'S3_BUCKET']) if (!env[k]) errs.push(`${k} is required`);
  if (prod) {
    const weak = (v?: string) => !v || v.length < 32 || /change-?me/i.test(v);
    if (weak(env.JWT_SECRET)) errs.push('JWT_SECRET must be at least 32 random characters in production');
    if (!env.WEB_ORIGIN) errs.push('WEB_ORIGIN must be set in production (CORS)');
  }
  return errs;
}
