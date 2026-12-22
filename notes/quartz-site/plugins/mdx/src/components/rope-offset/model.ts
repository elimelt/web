// RoPE, free of the DOM, in the convention of Hugging Face's Llama code
// (apply_rotary_pos_emb with rotate_half): a head of dimension d is split
// into halves, and dimension i is paired with dimension i + d/2. Pair i at
// position p is rotated by the angle p * theta_i, theta_i = base^(-2i/d).
// The score between a query at m and a key at n is then
//   q_m . k_n = sum_i |q_i| |k_i| cos(phi_q,i - phi_k,i + (m - n) theta_i),
// a function of m - n alone, one term per pair.

import { mulberry32 } from "../../shared/random";

export const D = 64;
export const HALF = D / 2;
export const BASE = 10000;
export const POSITIONS = 256;

/** theta_i for each of the D/2 pairs, as HF computes inv_freq. */
export function invFreq(d = D, base = BASE): number[] {
  return Array.from({ length: d / 2 }, (_, i) => 1 / Math.pow(base, (2 * i) / d));
}

export const THETA = invFreq();

/** Tokens per full turn of pair i. */
export const wavelength = (i: number): number => (2 * Math.PI) / THETA[i];

/** x rotated to position p: x * cos + rotate_half(x) * sin, with cos and sin repeated over both halves. */
export function rotate(x: number[], p: number, theta: number[] = THETA): number[] {
  const h = x.length / 2;
  const out = new Array(x.length);
  for (let i = 0; i < h; i++) {
    const a = p * theta[i];
    const c = Math.cos(a);
    const s = Math.sin(a);
    out[i] = x[i] * c - x[i + h] * s;
    out[i + h] = x[i + h] * c + x[i] * s;
  }
  return out;
}

export const dot = (a: number[], b: number[]): number => a.reduce((s, v, i) => s + v * b[i], 0);

export interface Dial {
  i: number;
  /** Rotated query and key components of pair i: [x_i, x_{i+d/2}]. */
  q: [number, number];
  k: [number, number];
  /** This pair's term of the score. */
  term: number;
}

export function dials(q: number[], k: number[], m: number, n: number): Dial[] {
  const qr = rotate(q, m);
  const kr = rotate(k, n);
  return Array.from({ length: HALF }, (_, i) => {
    const qi: [number, number] = [qr[i], qr[i + HALF]];
    const ki: [number, number] = [kr[i], kr[i + HALF]];
    return { i, q: qi, k: ki, term: qi[0] * ki[0] + qi[1] * ki[1] };
  });
}

export const score = (q: number[], k: number[], m: number, n: number): number => dot(rotate(q, m), rotate(k, n));

/** Standard normal vectors from a seed (Box-Muller over mulberry32). */
export function gaussian(seed: number, len = D): number[] {
  const r = mulberry32(seed);
  const out: number[] = [];
  while (out.length < len) {
    const u = Math.max(r(), 1e-12);
    const v = r();
    const rad = Math.sqrt(-2 * Math.log(u));
    out.push(rad * Math.cos(2 * Math.PI * v), rad * Math.sin(2 * Math.PI * v));
  }
  return out.slice(0, len);
}

export interface Vectors {
  q: number[];
  k: number[];
}

/** The query and key for a seed; with same, the key is the query itself. */
export function vectors(seed: number, same: boolean): Vectors {
  const q = gaussian(seed);
  return { q, k: same ? q : gaussian(seed + 7919) };
}
