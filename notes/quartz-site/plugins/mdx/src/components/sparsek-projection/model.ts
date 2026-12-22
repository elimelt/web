// The SparseK operator of Lou et al. (2024): the Euclidean projection of a
// score vector z onto { m in [0,1]^n : sum m = k }. Its solution is
// m_i = clip(z_i - tau, 0, 1) for the threshold tau at which the entries sum
// to k. The sum g(tau) = sum_i clip(z_i - tau, 0, 1) is continuous,
// piecewise linear and non-increasing in tau, with kinks only at z_i and
// z_i - 1, so sorting those 2n breakpoints and interpolating linearly inside
// the one segment where g crosses k gives tau exactly.
//
// The starting scores are a recorded attention row: the log attention weights
// of one query of the character-level decoder in the decoder-only
// transformers note. SparseK's own scores come from a learned linear scorer
// that does not depend on the query; the recorded row only supplies realistic
// values, and the reader can drag any of them.

import initial from "../../../../../../content/ml/deep-learning/decoder-only-transformers-experiments/figure/initial.json";

/** The recorded row: query position ROW attends to keys 0..ROW. */
export const ROW = 15;
const rec = initial as { chars: string; ids: number[]; rows: number[][]; layer: number; head: number };
export const KEYS: string[] = rec.ids.slice(0, ROW + 1).map((i) => rec.chars[i]);
/** Natural logs of the recorded attention weights, rounded to 0.01. */
export const RECORDED: number[] = rec.rows[ROW].map((p) => Math.round(Math.log(p) * 100) / 100);
export const LAYER = rec.layer;
export const HEAD = rec.head;
export const N = RECORDED.length;

export const Z_MIN = -7;
export const Z_MAX = 1;

/** g(tau) = sum of clip(z_i - tau, 0, 1). */
export const maskSum = (z: number[], tau: number): number => z.reduce((s, v) => s + Math.min(1, Math.max(0, v - tau)), 0);

export interface Projection {
  tau: number;
  m: number[];
  /** Indices with 0 < m_i < 1: the only entries whose scores receive gradient. */
  fractional: number[];
  ones: number[];
}

/** Exact projection of z onto the capped simplex with sum k, for 0 < k < n. */
export function project(z: number[], k: number): Projection {
  const n = z.length;
  if (!(k > 0 && k < n)) throw new Error(`k must lie strictly between 0 and ${n}`);
  const bps = [...new Set(z.flatMap((v) => [v, v - 1]))].sort((a, b) => a - b);
  // g is non-increasing; g(bps[0]) = n > k and g(bps[last]) = 0 < k.
  let tau = bps[0];
  for (let j = 0; j + 1 < bps.length; j++) {
    const a = bps[j];
    const b = bps[j + 1];
    const ga = maskSum(z, a);
    const gb = maskSum(z, b);
    if (ga >= k && gb <= k) {
      tau = ga === gb ? (a + b) / 2 : a + ((ga - k) / (ga - gb)) * (b - a);
      break;
    }
  }
  const m = z.map((v) => Math.min(1, Math.max(0, v - tau)));
  const eps = 1e-12;
  return {
    tau,
    m,
    fractional: m.flatMap((v, i) => (v > eps && v < 1 - eps ? [i] : [])),
    ones: m.flatMap((v, i) => (v >= 1 - eps ? [i] : [])),
  };
}

/**
 * The Jacobian dm/dz: on the fractional set S it is I - 11^T/|S|, and zero
 * elsewhere (Martins and Astudillo's sparsemax Jacobian, restricted to S).
 */
export function jacobian(p: Projection, n: number): number[][] {
  const J = Array.from({ length: n }, () => new Array(n).fill(0));
  const S = p.fractional;
  for (const i of S) for (const j of S) J[i][j] = (i === j ? 1 : 0) - 1 / S.length;
  return J;
}

/** The keys one query attends to: nonzero mask entries, plus the last w positions. */
export function attended(p: Projection, w: number, n: number): { selected: boolean[]; window: boolean[]; count: number } {
  const selected = p.m.map((v) => v > 1e-12);
  const window = Array.from({ length: n }, (_, i) => i >= n - w);
  const count = selected.reduce((c, s, i) => c + (s || window[i] ? 1 : 0), 0);
  return { selected, window, count };
}
