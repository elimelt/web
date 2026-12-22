// HyperLogLog sketches of two ranges of a key list, their register-wise
// maximum, and the union and inclusion-exclusion intersection estimates.
// Keys arrive as 32-bit hash values. The first p bits pick a register and
// the remaining q = 32 - p bits give rho; the estimate is Ertl's (2017), the
// estimator the note measures, with q = 32 - p.

export type Range = [number, number];

/** Decodes base64 little-endian uint32 values. */
export function decode(b64: string): Uint32Array {
  const bin = atob(b64);
  const out = new Uint32Array(bin.length >> 2);
  for (let i = 0; i < out.length; i++) {
    const o = 4 * i;
    out[i] = (bin.charCodeAt(o) | (bin.charCodeAt(o + 1) << 8) | (bin.charCodeAt(o + 2) << 16) | (bin.charCodeAt(o + 3) << 24)) >>> 0;
  }
  return out;
}

/** Seed 0 keeps the recorded hash; any other seed remixes it with MurmurHash3's finalizer. */
export function rehash(h: number, seed: number): number {
  if (!seed) return h >>> 0;
  let x = (h ^ Math.imul(seed, 0x9e3779b9)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

/** Adds the keys hashes[lo..hi) to the registers in place. */
export function add(regs: Uint8Array, p: number, hashes: Uint32Array, [lo, hi]: Range, seed: number): Uint8Array {
  const q = 32 - p;
  for (let i = lo; i < hi; i++) {
    const x = rehash(hashes[i], seed);
    const j = x >>> q;
    const w = (x << p) >>> 0;
    const rho = w === 0 ? q + 1 : Math.clz32(w) + 1;
    if (rho > regs[j]) regs[j] = rho;
  }
  return regs;
}

export function sketch(p: number, hashes: Uint32Array, ranges: Range[], seed = 0): Uint8Array {
  const regs = new Uint8Array(1 << p);
  for (const r of ranges) add(regs, p, hashes, r, seed);
  return regs;
}

/** The sketch of a union: the register-wise maximum. */
export function merge(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length);
  for (let j = 0; j < a.length; j++) out[j] = a[j] > b[j] ? a[j] : b[j];
  return out;
}

function sigma(x: number): number {
  if (x === 1) return Infinity;
  let y = 1;
  let z = x;
  let zp: number;
  do {
    x *= x;
    zp = z;
    z += x * y;
    y += y;
  } while (zp !== z);
  return z;
}

function tau(x: number): number {
  if (x === 0 || x === 1) return 0;
  let y = 1;
  let z = 1 - x;
  let zp: number;
  do {
    x = Math.sqrt(x);
    zp = z;
    y *= 0.5;
    z -= (1 - x) * (1 - x) * y;
  } while (zp !== z);
  return z / 3;
}

const ALPHA_INF = 1 / (2 * Math.LN2);

/** Ertl's estimator from the register counts C_0..C_{q+1}. */
export function estimate(regs: Uint8Array, p: number): number {
  const m = regs.length;
  const q = 32 - p;
  const C = new Array<number>(q + 2).fill(0);
  for (const v of regs) C[v]++;
  let z = m * tau(1 - C[q + 1] / m);
  for (let k = q; k >= 1; k--) z = 0.5 * (z + C[k]);
  z += m * sigma(C[0] / m);
  return (ALPHA_INF * m * m) / z;
}

export const len = ([lo, hi]: Range) => Math.max(0, hi - lo);

/** Exact sizes of A, B, their union and their intersection, for ranges of distinct keys. */
export function exact(a: Range, b: Range) {
  const inter = len([Math.max(a[0], b[0]), Math.min(a[1], b[1])]);
  return { a: len(a), b: len(b), union: len(a) + len(b) - inter, inter };
}

export interface Estimates {
  a: number;
  b: number;
  union: number;
  inter: number;
}

/** One draw: sketch A and B, merge, estimate all four quantities. */
export function estimates(p: number, hashes: Uint32Array, a: Range, b: Range, seed = 0) {
  const sa = sketch(p, hashes, [a], seed);
  const sb = sketch(p, hashes, [b], seed);
  const su = merge(sa, sb);
  const ea = estimate(sa, p);
  const eb = estimate(sb, p);
  const eu = estimate(su, p);
  return { sa, sb, su, est: { a: ea, b: eb, union: eu, inter: ea + eb - eu } as Estimates };
}

/** Root-mean-square error of each estimate over hash seeds 1..seeds, relative to the exact value (absolute where that is 0). */
export function spread(p: number, hashes: Uint32Array, a: Range, b: Range, seeds: number): Estimates {
  const ex = exact(a, b);
  const acc = { a: 0, b: 0, union: 0, inter: 0 };
  for (let s = 1; s <= seeds; s++) {
    const { est } = estimates(p, hashes, a, b, s);
    for (const k of ["a", "b", "union", "inter"] as const) {
      const err = ex[k] ? (est[k] - ex[k]) / ex[k] : est[k];
      acc[k] += err * err;
    }
  }
  for (const k of ["a", "b", "union", "inter"] as const) acc[k] = Math.sqrt(acc[k] / seeds);
  return acc;
}
