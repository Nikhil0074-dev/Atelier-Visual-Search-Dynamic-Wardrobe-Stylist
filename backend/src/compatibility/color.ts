export type Lab = [number, number, number];
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function hexToLab(hex: string): Lab {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => lin(v / 255));
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
export const lch = (l: Lab) => ({ L: l[0], C: Math.hypot(l[1], l[2]), h: (Math.atan2(l[2], l[1]) * 180 / Math.PI + 360) % 360 });

/** CIEDE2000 perceptual difference (Sharma, Wu, Dalal 2005). */
export function deltaE2000(p: Lab, q: Lab): number {
  const [L1, a1, b1] = p, [L2, a2, b2] = q, rad = Math.PI / 180, deg = 180 / Math.PI;
  const Cb = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2, C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const hue = (b: number, a: number) => (b === 0 && a === 0 ? 0 : (Math.atan2(b, a) * deg + 360) % 360);
  const h1p = hue(b1, a1p), h2p = hue(b2, a2p), prod = C1p * C2p;
  let dhp = 0;
  if (prod !== 0) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
  const dHp = 2 * Math.sqrt(prod) * Math.sin(dhp * rad / 2);
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (prod !== 0) hbp = Math.abs(h1p - h2p) <= 180 ? hbp / 2 : hbp < 360 ? (hbp + 360) / 2 : (hbp - 360) / 2;
  const T = 1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) + 0.32 * Math.cos((3 * hbp + 6) * rad) - 0.2 * Math.cos((4 * hbp - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T, Rt = -Math.sin(2 * dTheta * rad) * Rc;
  const dL = (L2 - L1) / Sl, dC = (C2p - C1p) / Sc, dH = dHp / Sh;
  return Math.sqrt(dL * dL + dC * dC + dH * dH + Rt * dC * dH);
}

/** Fashion neutrals: greys, black, white, deep navy, and low-chroma earth tones (beige, tan, brown, cream). */
export function isNeutral(hex: string): boolean {
  const { L, C, h } = lch(hexToLab(hex));
  return C < 14 || (L < 25 && C < 35) || (h >= 45 && h <= 105 && C < 35);
}

export type Harmony = { score: number; relation: string };
/** Hue-rule harmony. Perceptual distance alone cannot say whether two colors look good together. */
export function harmony(hexA?: string | null, hexB?: string | null): Harmony {
  if (!hexA || !hexB) return { score: 60, relation: 'unknown' };
  const A = lch(hexToLab(hexA)), B = lch(hexToLab(hexB));
  const nA = isNeutral(hexA), nB = isNeutral(hexB);
  if (nA && nB) return { score: 85 + (Math.abs(A.L - B.L) >= 25 ? 5 : 0), relation: 'neutral pair' };
  if (nA || nB) return { score: 82, relation: 'neutral with color' };
  let dh = Math.abs(A.h - B.h); if (dh > 180) dh = 360 - dh;
  let s: number, relation: string;
  if (dh <= 15) [s, relation] = Math.abs(A.L - B.L) >= 15 ? [88, 'monochromatic'] : [74, 'tone on tone'];
  else if (dh <= 40) [s, relation] = [84, 'analogous'];
  else if (dh >= 155) [s, relation] = [78, 'complementary'];
  else if (dh >= 105 && dh <= 135) [s, relation] = [66, 'triadic'];
  else [s, relation] = [48, 'tension'];
  if (A.C > 55 && B.C > 55 && s < 70) s -= 15; // two loud colors fighting
  return { score: Math.max(0, s), relation };
}
