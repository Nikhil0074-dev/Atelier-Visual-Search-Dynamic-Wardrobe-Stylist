import { createHash, randomBytes } from 'crypto';

export const RESET_TTL_MIN = 30;
export const RESET_COOLDOWN_SEC = 60;
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
/** The emailed token is random; only its hash is stored, so a database leak cannot be used to reset passwords. */
export function newResetToken() { const token = randomBytes(32).toString('hex'); return { token, hash: hashToken(token) }; }
export const isUsable = (r: { expiresAt: Date; usedAt: Date | null }, now = new Date()) => !r.usedAt && r.expiresAt.getTime() > now.getTime();
