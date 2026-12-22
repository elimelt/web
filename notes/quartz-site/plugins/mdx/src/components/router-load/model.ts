// Router load model for the RouterLoad figure, free of the DOM.
//
// The data are the expert each token chose (argmax of the router softmax) in
// one switch layer of a released Switch-Base encoder, for four kinds of real
// text, in 256-token windows. The figure gives every expert a buffer of
// ceil(c * B / N) tokens and counts the tokens that overflow, the tokens a
// fixed-capacity switch layer drops: exactly in expectation for batches of
// independent tokens, by sampling whole windows for batches of sequences, and
// in 20 sampled batches for the setting the reader picks.

import { mulberry32 } from "../../shared/random";

export const DOMAINS = ["prose", "code", "shakespeare", "math"] as const;
export type Domain = (typeof DOMAINS)[number];
export type Traffic = Domain | "mixed";
export type Mode = "tokens" | "sequences";

export interface RouterData {
  model: string; // "e8" | "e64"
  layer: number; // encoder block index in the checkpoint
  N: number; // routed experts
  win: number; // tokens per window
  domains: Record<Domain, string>; // base64, one byte per token: chosen expert
}

export interface Routes {
  model: string;
  layer: number;
  N: number;
  win: number;
  choices: Record<Domain, Uint8Array>;
}

export const BATCHES = [16, 64, 256, 1024, 4096];

function fromBase64(s: string): Uint8Array {
  if (typeof atob === "function") {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(s, "base64"));
}

export function loadRoutes(d: RouterData): Routes {
  const choices = {} as Record<Domain, Uint8Array>;
  for (const k of DOMAINS) {
    const a = fromBase64(d.domains[k]);
    if (a.length % d.win) throw new Error(`${k}: ${a.length} tokens is not a whole number of windows`);
    for (const e of a) if (e >= d.N) throw new Error(`${k}: expert ${e} out of range`);
    choices[k] = a;
  }
  return { model: d.model, layer: d.layer, N: d.N, win: d.win, choices };
}

/** The windows (as arrays of choices) that make up a traffic pool. */
export function pool(r: Routes, t: Traffic): Uint8Array[] {
  const doms = t === "mixed" ? DOMAINS : [t];
  const out: Uint8Array[] = [];
  for (const d of doms) {
    const a = r.choices[d];
    for (let s = 0; s < a.length; s += r.win) out.push(a.subarray(s, s + r.win));
  }
  return out;
}

/** Share of the whole pool's tokens that chose each expert. */
export function poolLoad(r: Routes, t: Traffic): Float64Array {
  const f = new Float64Array(r.N);
  let n = 0;
  for (const w of pool(r, t)) for (const e of w) (f[e]++, n++);
  for (let i = 0; i < r.N; i++) f[i] /= n;
  return f;
}

export function capacity(cf: number, B: number, N: number): number {
  // round first so 1.15 * 64 / 8 does not become 9.200000000000001 -> 10
  return Math.ceil(Math.round(cf * B / N * 1e9) / 1e9);
}

/**
 * One batch of B chosen experts. "tokens": B tokens drawn independently, with
 * replacement, from the pool (decode-like: one token from each of B requests).
 * "sequences": whole windows (B >= win, distinct windows) or one contiguous
 * span of B tokens in a random window (prefill-like).
 */
export function sampleBatch(windows: Uint8Array[], B: number, mode: Mode, rand: () => number): Uint8Array {
  const out = new Uint8Array(B);
  const W = windows.length;
  const win = windows[0].length;
  if (mode === "tokens") {
    for (let i = 0; i < B; i++) {
      const w = windows[Math.floor(rand() * W)];
      out[i] = w[Math.floor(rand() * win)];
    }
    return out;
  }
  if (B < win) {
    const w = windows[Math.floor(rand() * W)];
    const s = Math.floor(rand() * (win - B + 1));
    out.set(w.subarray(s, s + B));
    return out;
  }
  const k = B / win;
  // partial Fisher-Yates over window indices: k distinct windows when k <= W
  const idx = Array.from({ length: W }, (_, i) => i);
  for (let j = 0; j < k; j++) {
    let pick: number;
    if (k <= W) {
      const r = j + Math.floor(rand() * (W - j));
      [idx[j], idx[r]] = [idx[r], idx[j]];
      pick = idx[j];
    } else pick = Math.floor(rand() * W);
    out.set(windows[pick], j * win);
  }
  return out;
}

export function counts(batch: Uint8Array, N: number): Int32Array {
  const n = new Int32Array(N);
  for (const e of batch) n[e]++;
  return n;
}

export function dropped(n: Int32Array, C: number): number {
  let d = 0;
  for (const v of n) if (v > C) d += v - C;
  return d;
}

// ---------- the drop-rate grid ----------

/** Capacity factors down the grid; tokens per batch (BATCHES) across it. */
export const CFS = [1, 1.25, 1.5, 2, 3];
export const MODES: Mode[] = ["tokens", "sequences"];
/** Batches sampled per batch size for a whole-sequence cell's mean. */
export const SEQ_BATCHES = 2000;
/** Batches drawn for the strip under the grid. */
export const STRIP = 20;

/**
 * Expected fraction of B independent tokens dropped: E Σᵢ (nᵢ − C)⁺ / B with
 * nᵢ ~ Binomial(B, fᵢ), summed exactly in log space so (1 − f)^B cannot
 * underflow.
 */
export function exactTokenDrop(f: ArrayLike<number>, B: number, cf: number): number {
  const C = capacity(cf, B, f.length);
  let total = 0;
  for (let i = 0; i < f.length; i++) {
    const p = f[i];
    if (p <= 0 || C >= B) continue;
    if (p >= 1) {
      total += B - C;
      continue;
    }
    const lr = Math.log(p) - Math.log1p(-p);
    let lp = B * Math.log1p(-p); // log P(n = 0)
    for (let n = 0; n < B; n++) {
      if (n > C) total += Math.exp(lp) * (n - C);
      lp += Math.log(B - n) - Math.log(n + 1) + lr;
    }
    total += Math.exp(lp) * (B - C); // n = B
  }
  return total / B;
}

/** Drop rate of each cell, [capacity factor][batch size], for one kind of batch. */
export type Grid = number[][];

/**
 * The grid for one text: exact expectations for independent tokens, and for
 * whole sequences the mean over SEQ_BATCHES sampled batches per batch size
 * (the same batches for every capacity factor).
 */
export function grids(r: Routes, t: Traffic, R = SEQ_BATCHES): Record<Mode, Grid> {
  const f = poolLoad(r, t);
  const tokens = CFS.map((c) => BATCHES.map((B) => exactTokenDrop(f, B, c)));
  const windows = pool(r, t);
  const sums = CFS.map(() => BATCHES.map(() => 0));
  BATCHES.forEach((B, j) => {
    const rand = mulberry32(5000 + B + 31 * (DOMAINS.indexOf(t as Domain) + 1));
    for (let k = 0; k < R; k++) {
      const n = counts(sampleBatch(windows, B, "sequences", rand), r.N);
      CFS.forEach((c, i) => (sums[i][j] += dropped(n, capacity(c, B, r.N)) / B));
    }
  });
  return { tokens, sequences: sums.map((row) => row.map((v) => v / R)) };
}

/** STRIP sampled batches for one setting: tokens per expert in each. Seeded by the setting, so the build and the browser draw the same ones. */
export function strip(r: Routes, t: Traffic, B: number, mode: Mode): Int32Array[] {
  const windows = pool(r, t);
  const rand = mulberry32(77 + B + (mode === "tokens" ? 0 : 7919) + 131 * (DOMAINS.indexOf(t as Domain) + 1));
  return Array.from({ length: STRIP }, () => counts(sampleBatch(windows, B, mode, rand), r.N));
}
