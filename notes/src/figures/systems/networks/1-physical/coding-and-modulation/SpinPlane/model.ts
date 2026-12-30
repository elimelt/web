// Square constellations at one average power, white Gaussian noise, and a
// receiver whose carrier oscillator turns slowly against the sender's.
// The same random draws serve every setting, so sliders move the same points.

export const N = 1500;
export const SIZES = [2, 4, 16, 64, 256] as const;
export type Size = (typeof SIZES)[number];
export const NAMES: Record<Size, string> = { 2: "BPSK", 4: "QPSK", 16: "16-QAM", 64: "64-QAM", 256: "256-QAM" };

export const side = (m: Size): number => (m === 2 ? 2 : Math.sqrt(m));
/** Half the distance between neighbours, for a mean power of 1. */
export const half = (m: Size): number => (m === 2 ? 1 : Math.sqrt(3 / (2 * (m - 1))));

/** The value of column or row k. */
const level = (k: number, m: Size): number => (2 * k - side(m) + 1) * half(m);
const nearest = (v: number, m: Size): number => Math.max(0, Math.min(side(m) - 1, Math.round((v / half(m) + side(m) - 1) / 2)));

export function mulberry(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Draw { u: number; v: number; nx: number; ny: number }
export function draws(n = N, seed = 1): Draw[] {
  const r = mulberry(seed);
  return Array.from({ length: n }, () => {
    const u = r(), v = r(), radius = Math.sqrt(-2 * Math.log(1 - r())), angle = 2 * Math.PI * r();
    return { u, v, nx: radius * Math.cos(angle), ny: radius * Math.sin(angle) };
  });
}

export interface Point { x: number; y: number; wrong: boolean }

/** snr: symbol energy over noise density, in dB. turn: degrees gained by the last symbol. */
export function receive(m: Size, snr: number, turn: number, ds: Draw[]): Point[] {
  const sigma = Math.sqrt(1 / (2 * 10 ** (snr / 10)));
  return ds.map((d, i) => {
    const col = Math.floor(d.u * side(m)), row = m === 2 ? 0 : Math.floor(d.v * side(m));
    const sx = level(col, m), sy = m === 2 ? 0 : level(row, m);
    const a = ((turn * Math.PI) / 180) * (ds.length > 1 ? i / (ds.length - 1) : 0);
    const x = sx * Math.cos(a) - sy * Math.sin(a) + sigma * d.nx;
    const y = sx * Math.sin(a) + sy * Math.cos(a) + sigma * d.ny;
    return { x, y, wrong: nearest(x, m) !== col || (m !== 2 && nearest(y, m) !== row) };
  });
}

/** Tail of the normal distribution (Abramowitz and Stegun 26.2.17, error under 1e-7). */
export function Q(x: number): number {
  if (x < 0) return 1 - Q(-x);
  const t = 1 / (1 + 0.2316419 * x);
  return (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
}

/** Chance that a symbol is misread, with a steady carrier. */
export function chance(m: Size, snr: number): number {
  const s = 10 ** (snr / 10);
  if (m === 2) return Q(Math.sqrt(2 * s));
  const p = 2 * (1 - 1 / Math.sqrt(m)) * Q(Math.sqrt((3 * s) / (m - 1)));
  return 1 - (1 - p) ** 2;
}
