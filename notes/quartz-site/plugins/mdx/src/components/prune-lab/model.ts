// The arithmetic behind the pruning figure, free of the DOM so the build, the
// browser and the tests run the same code. The layer is the one the
// quantization figure uses: the inputs X reaching the feed-forward output
// projection (wo) of encoder layer 8 in Google's T5 v1.1 base (LM-adapted)
// for 24 tokens of a Go blog post, and 16 of that projection's 768 output
// columns W, as released. prune-layer.json adds each input channel's RMS over
// 128 calibration windows (Wanda's activation norm, up to a constant) and,
// for whole-layer comparison groups, the score threshold over the full
// 2048 x 768 matrix. Everything below prunes those numbers and multiplies,
// as prune.py does for the whole model; the figure runs magnitude pruning and
// Wanda side by side and draws where each one cuts.

import { loadLayer as loadQuantLayer, type LayerData } from "../outlier-lab/model";

export type { LayerData };

export interface PruneData {
  linear: string;
  model: string;
  n_cal_tokens: number;
  rms_f16: number[];
  grid: number[];
  layer_threshold: { magnitude: number[]; wanda: number[] };
  sweep: Sweep;
}

/** Whole-model perplexity on the Go-blog evaluation windows, measured offline. */
export interface Sweep {
  dense: number;
  sparsity: number[];
  curves: { key: string; label: string; ppl: number[] }[];
  nm: { key: string; label: string; pattern: string; ppl: number }[];
}

export interface Layer {
  tokens: string[];
  T: number;
  N: number;
  C: number;
  X: Float64Array; // T x N
  W: Float64Array; // N x C
  Y: Float64Array; // T x C, exact product
  rms: Float64Array; // N
  grid: number[];
  thr: { magnitude: number[]; wanda: number[] };
}

export type Method = "magnitude" | "wanda";
export type Group = "output" | "layer";
export type Pattern = "unstructured" | "2:4" | "4:8";

export interface Settings {
  method: Method;
  group: Group;
  pattern: Pattern;
  level: number; // index into grid (unstructured sparsity)
}

/** The comparison groups the figure offers: unstructured within each output or the whole layer, or an n:m pattern. */
export type Compete = "output" | "layer" | "4:8" | "2:4";
export const COMPETE: Compete[] = ["output", "layer", "4:8", "2:4"];

export function settingsFor(method: Method, compete: Compete, level: number): Settings {
  return compete === "output" || compete === "layer"
    ? { method, group: compete, pattern: "unstructured", level }
    : { method, group: "output", pattern: compete, level };
}

export interface Result {
  keep: Uint8Array; // N x C, 1 = kept
  sparsity: number; // fraction of the shown weights removed
  relErr: number; // ||X Wp - X W|| / ||X W||
  tokenErr: Float64Array; // per token
  normRemoved: number; // ||W - Wp||_F / ||W||_F over the shown columns
  keptByChannel: Float64Array; // per input channel, fraction of the C weights kept
}

export function loadLayer(q: LayerData, p: PruneData): Layer {
  const L = loadQuantLayer(q);
  if (p.rms_f16.length !== L.N) throw new Error("prune-layer.json does not match the layer");
  return {
    tokens: L.tokens,
    T: L.T,
    N: L.N,
    C: L.C,
    X: L.X,
    W: L.W,
    Y: L.Y,
    rms: Float64Array.from(p.rms_f16),
    grid: p.grid,
    thr: p.layer_threshold,
  };
}

/** Importance of weight (j, c): |w| for magnitude, |w| * ||x_j|| for Wanda. */
export function scores(L: Layer, method: Method): Float64Array {
  const S = new Float64Array(L.N * L.C);
  for (let j = 0; j < L.N; j++) {
    const a = method === "wanda" ? L.rms[j] : 1;
    for (let c = 0; c < L.C; c++) S[j * L.C + c] = Math.abs(L.W[j * L.C + c]) * a;
  }
  return S;
}

/** Ascending order of one column's scores, ties by input index (numpy's stable argsort). */
function orderOf(vals: Float64Array): Int32Array {
  const idx = Int32Array.from({ length: vals.length }, (_, i) => i);
  idx.sort((a, b) => vals[a] - vals[b] || a - b);
  return idx;
}

export function mask(L: Layer, set: Settings): Uint8Array {
  const S = scores(L, set.method);
  const { N, C } = L;
  const keep = new Uint8Array(N * C).fill(1);
  if (set.pattern !== "unstructured") {
    const m = set.pattern === "2:4" ? 4 : 8;
    const drop = m / 2;
    const g = new Float64Array(m);
    for (let c = 0; c < C; c++)
      for (let j0 = 0; j0 < N; j0 += m) {
        for (let i = 0; i < m; i++) g[i] = S[(j0 + i) * C + c];
        const o = orderOf(g);
        for (let i = 0; i < drop; i++) keep[(j0 + o[i]) * C + c] = 0;
      }
    return keep;
  }
  const s = L.grid[set.level];
  if (set.group === "layer") {
    const t = L.thr[set.method][set.level];
    for (let i = 0; i < N * C; i++) keep[i] = S[i] > t ? 1 : 0;
    return keep;
  }
  const k = Math.floor(N * s);
  const col = new Float64Array(N);
  for (let c = 0; c < C; c++) {
    for (let j = 0; j < N; j++) col[j] = S[j * C + c];
    const o = orderOf(col);
    for (let i = 0; i < k; i++) keep[o[i] * C + c] = 0;
  }
  return keep;
}

export function prune(L: Layer, set: Settings): Result {
  const { T, N, C, X, W, Y } = L;
  const keep = mask(L, set);
  const Wp = new Float64Array(N * C);
  let rem = 0;
  let tot = 0;
  let removed = 0;
  const keptByChannel = new Float64Array(N);
  for (let j = 0; j < N; j++) {
    let k = 0;
    for (let c = 0; c < C; c++) {
      const i = j * C + c;
      const w = W[i];
      tot += w * w;
      if (keep[i]) {
        Wp[i] = w;
        k++;
      } else {
        rem += w * w;
        removed++;
      }
    }
    keptByChannel[j] = k / C;
  }
  const tokenErr = new Float64Array(T);
  let num = 0;
  let den = 0;
  for (let t = 0; t < T; t++) {
    let tn = 0;
    let td = 0;
    for (let c = 0; c < C; c++) {
      let acc = 0;
      for (let j = 0; j < N; j++) acc += X[t * N + j] * Wp[j * C + c];
      const y = Y[t * C + c];
      tn += (acc - y) ** 2;
      td += y * y;
    }
    tokenErr[t] = td > 0 ? Math.sqrt(tn / td) : 0;
    num += tn;
    den += td;
  }
  return {
    keep,
    sparsity: removed / (N * C),
    relErr: Math.sqrt(num / den),
    tokenErr,
    normRemoved: Math.sqrt(rem / tot),
    keptByChannel,
  };
}

/** The input channel with the largest activation RMS. */
export function loudest(L: Layer): number {
  let best = 0;
  for (let j = 1; j < L.N; j++) if (L.rms[j] > L.rms[best]) best = j;
  return best;
}

/**
 * The score below which column c's weights are removed, for drawing the cut:
 * between the largest removed and the smallest kept score (geometric mean)
 * for a per-output group, the whole layer's threshold for a whole-layer
 * group. Null when nothing is removed or the pattern has no single cut.
 */
export function cutScore(L: Layer, method: Method, compete: Compete, level: number, c: number): number | null {
  if (compete === "4:8" || compete === "2:4") return null;
  if (compete === "layer") {
    const t = L.thr[method][level];
    return t > 0 ? t : null;
  }
  const k = Math.floor(L.N * L.grid[level]);
  if (k === 0) return null;
  const S = scores(L, method);
  const col = Float64Array.from({ length: L.N }, (_, j) => S[j * L.C + c]).sort();
  return k >= L.N ? col[L.N - 1] : Math.sqrt(col[k - 1] * col[k]);
}

/** Fraction of each output column's weights that a mask removes. */
export function removedByColumn(L: Layer, keep: Uint8Array): Float64Array {
  const out = new Float64Array(L.C);
  for (let j = 0; j < L.N; j++) for (let c = 0; c < L.C; c++) out[c] += 1 - keep[j * L.C + c];
  return out.map((v) => v / L.N);
}

/** The level (index into grid) whose magnitude cut in column c lies nearest |w| = a: what dragging the cut to a selects. */
export function levelAt(L: Layer, compete: Compete, c: number, a: number): number {
  let best = 0;
  let gap = Infinity;
  for (let lv = 0; lv < L.grid.length; lv++) {
    const t = cutScore(L, "magnitude", compete, lv, c) ?? 1e-6;
    const d = Math.abs(Math.log(Math.max(t, 1e-6)) - Math.log(Math.max(a, 1e-6)));
    if (d < gap) {
      gap = d;
      best = lv;
    }
  }
  return best;
}
