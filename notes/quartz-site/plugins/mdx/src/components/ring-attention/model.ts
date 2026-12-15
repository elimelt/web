// Ring attention on N simulated ranks, run step by step on small seeded
// Q, K, V (S tokens, head dimension D, one head).
//
// Each rank holds the query, key and value rows of the positions its layout
// assigns to it. At ring step i, rank r holds the K/V block of rank
// (r - i) mod N and updates, for every one of its query rows, the online
// softmax state: the running maximum m, the normalizer l and the unnormalized
// output acc. Entries the mask forbids are never computed; a row with no
// allowed key in a block skips the block. After N steps the output is acc / l.
// The model also computes softmax attention directly, so the figure can show
// how far apart the two results are.

import { mulberry32 } from "../../shared/random";

export type Layout = "contiguous" | "zigzag" | "striped";
export const LAYOUTS: readonly Layout[] = ["contiguous", "zigzag", "striped"];

export interface Inputs {
  S: number;
  D: number;
  Q: number[][];
  K: number[][];
  V: number[][];
}

/** Standard-normal rows from mulberry32 through the Box-Muller transform (cosine branch only). */
export function inputs(seed: number, S = 32, D = 4): Inputs {
  const rnd = mulberry32(seed);
  const normal = () => {
    const u1 = rnd();
    const u2 = rnd();
    return Math.sqrt(-2 * Math.log(1 - u1)) * Math.cos(2 * Math.PI * u2);
  };
  const mat = () => Array.from({ length: S }, () => Array.from({ length: D }, normal));
  const Q = mat();
  const K = mat();
  const V = mat();
  return { S, D, Q, K, V };
}

/** The positions each rank holds, in local order. */
export function layout(kind: Layout, S: number, N: number): number[][] {
  const out: number[][] = [];
  for (let r = 0; r < N; r++) {
    const pos: number[] = [];
    if (kind === "contiguous") {
      const c = S / N;
      for (let p = r * c; p < (r + 1) * c; p++) pos.push(p);
    } else if (kind === "zigzag") {
      const k = S / (2 * N);
      for (let p = r * k; p < (r + 1) * k; p++) pos.push(p);
      for (let p = (2 * N - 1 - r) * k; p < (2 * N - r) * k; p++) pos.push(p);
    } else {
      for (let p = r; p < S; p += N) pos.push(p);
    }
    out.push(pos);
  }
  return out;
}

export const allowed = (causal: boolean, q: number, k: number): boolean => !causal || k <= q;

export interface RowState {
  /** Running maximum, null while the row has seen no allowed key. */
  m: number | null;
  l: number;
}

export interface Run {
  N: number;
  causal: boolean;
  kind: Layout;
  lay: number[][];
  /** owner[p]: the rank holding position p. */
  owner: number[];
  /** step[q][k]: the ring step at which entry (q, k) was computed, or -1 if masked. */
  step: number[][];
  /** entries[i][r]: score entries rank r computes at step i. */
  entries: number[][];
  /** trace[q][i]: row q's state after step i. */
  trace: RowState[][];
  out: number[][];
  direct: number[][];
  maxDiff: number;
}

export function direct(inp: Inputs, causal: boolean): number[][] {
  const { S, D, Q, K, V } = inp;
  const scale = 1 / Math.sqrt(D);
  const out: number[][] = [];
  for (let q = 0; q < S; q++) {
    const s: number[] = [];
    let mx = -Infinity;
    for (let k = 0; k < S; k++) {
      if (!allowed(causal, q, k)) continue;
      let dot = 0;
      for (let d = 0; d < D; d++) dot += Q[q][d] * K[k][d];
      s[k] = dot * scale;
      mx = Math.max(mx, s[k]);
    }
    let z = 0;
    const o = new Array<number>(D).fill(0);
    for (let k = 0; k < S; k++) {
      if (!allowed(causal, q, k)) continue;
      const p = Math.exp(s[k] - mx);
      z += p;
      for (let d = 0; d < D; d++) o[d] += p * V[k][d];
    }
    out.push(o.map((x) => x / z));
  }
  return out;
}

export function run(inp: Inputs, N: number, causal: boolean, kind: Layout): Run {
  const { S, D, Q, K, V } = inp;
  const scale = 1 / Math.sqrt(D);
  const lay = layout(kind, S, N);
  const owner = new Array<number>(S);
  lay.forEach((pos, r) => pos.forEach((p) => (owner[p] = r)));
  const step = Array.from({ length: S }, () => new Array<number>(S).fill(-1));
  const entries = Array.from({ length: N }, () => new Array<number>(N).fill(0));
  const m = new Array<number>(S).fill(-Infinity);
  const l = new Array<number>(S).fill(0);
  const acc = Array.from({ length: S }, () => new Array<number>(D).fill(0));
  const trace: RowState[][] = Array.from({ length: S }, () => []);
  for (let i = 0; i < N; i++) {
    for (let r = 0; r < N; r++) {
      const ks = lay[(r - i + N) % N];
      for (const q of lay[r]) {
        const s: number[] = [];
        let bmax = -Infinity;
        for (const k of ks) {
          if (!allowed(causal, q, k)) continue;
          let dot = 0;
          for (let d = 0; d < D; d++) dot += Q[q][d] * K[k][d];
          s.push(dot * scale);
          bmax = Math.max(bmax, dot * scale);
        }
        if (!s.length) continue;
        const mNew = Math.max(m[q], bmax);
        const alpha = m[q] === -Infinity ? 0 : Math.exp(m[q] - mNew);
        let lb = 0;
        const ob = new Array<number>(D).fill(0);
        let j = 0;
        for (const k of ks) {
          if (!allowed(causal, q, k)) continue;
          const p = Math.exp(s[j++] - mNew);
          lb += p;
          for (let d = 0; d < D; d++) ob[d] += p * V[k][d];
          step[q][k] = i;
          entries[i][r]++;
        }
        l[q] = l[q] * alpha + lb;
        for (let d = 0; d < D; d++) acc[q][d] = acc[q][d] * alpha + ob[d];
        m[q] = mNew;
      }
    }
    for (let q = 0; q < S; q++) trace[q].push({ m: m[q] === -Infinity ? null : m[q], l: l[q] });
  }
  const out = acc.map((row, q) => row.map((x) => x / l[q]));
  const ref = direct(inp, causal);
  let maxDiff = 0;
  for (let q = 0; q < S; q++) for (let d = 0; d < D; d++) maxDiff = Math.max(maxDiff, Math.abs(out[q][d] - ref[q][d]));
  return { N, causal, kind, lay, owner, step, entries, trace, out, direct: ref, maxDiff };
}

/** Total entries per rank over all steps. */
export const totals = (r: Run): number[] => r.lay.map((_, rank) => r.entries.reduce((a, row) => a + row[rank], 0));

/** Lockstep critical path: the sum over steps of the busiest rank's entries. */
export const critical = (r: Run): number => r.entries.reduce((a, row) => a + Math.max(...row), 0);

/**
 * Closed forms for causal masking with c = S / N tokens per rank: per-rank
 * totals and the lockstep critical path, in score entries. Without a mask
 * every rank computes c * S entries and every step c * c.
 */
export function closedForm(kind: Layout, S: number, N: number, causal: boolean): { totals: number[]; critical: number } {
  const c = S / N;
  if (!causal) return { totals: new Array<number>(N).fill(c * S), critical: N * c * c };
  if (kind === "contiguous") {
    return {
      totals: Array.from({ length: N }, (_, r) => r * c * c + (c * (c + 1)) / 2),
      critical: (c * (c + 1)) / 2 + (N - 1) * c * c,
    };
  }
  if (kind === "zigzag") {
    const k = c / 2;
    return { totals: new Array<number>(N).fill(2 * N * k * k + k), critical: 2 * k * k + k + (N - 1) * 2 * k * k };
  }
  return {
    totals: Array.from({ length: N }, (_, r) => (N * c * (c - 1)) / 2 + c * (r + 1)),
    critical: (N * c * (c + 1)) / 2,
  };
}
