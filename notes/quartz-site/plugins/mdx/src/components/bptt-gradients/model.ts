// Backpropagation through time on untrained recurrent cells. A vanilla tanh
// RNN, an LSTM and a GRU, each with N hidden units, run forward over T steps
// driven by fixed random inputs. The loss is a fixed linear readout of the
// last state, L = w . h_T with |w| = 1, and the backward pass records the
// norm of dL/ds_t at every earlier step, where s_t is the recurrent state
// (h_t, or h_t and c_t for the LSTM, each treated as an independent input of
// the next step). Every recurrent matrix is rho * Q with Q a random
// orthogonal matrix, so all its singular values and eigenvalue moduli equal
// rho. Nothing here touches the DOM, so the tests and the build share it.

import { mulberry32 } from "../../shared/random";

export const N = 32;
export const T = 100;
export const SEED = 11;
/** Norms are drawn down to this floor. */
export const FLOOR = 1e-12;

export type Cell = "vanilla" | "lstm" | "gru";
export const CELLS: Cell[] = ["vanilla", "lstm", "gru"];

export interface Params {
  /** Singular value of every recurrent matrix. */
  rho: number;
  /** Standard deviation of the input drive added to every pre-activation. */
  drive: number;
  /** Carry-gate bias: +b on the LSTM forget gate, -b on the GRU update gate. */
  bias: number;
}

export interface Preset {
  id: string;
  rho: number;
  bias: number;
  cells: Cell[];
}

export const PRESETS: Preset[] = [
  { id: "vanilla", rho: 0.9, bias: 1, cells: ["vanilla"] },
  { id: "gated", rho: 0.9, bias: 2, cells: ["vanilla", "lstm", "gru"] },
];

export const DRIVE = 0.5;

export const presetById = (id: string | undefined): Preset => PRESETS.find((p) => p.id === id) ?? PRESETS[0];

/** Box-Muller normals from a seeded generator. */
export function normals(seed: number): () => number {
  const rand = mulberry32(seed);
  return () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

/** A random orthogonal n x n matrix (row-major), Gram-Schmidt on Gaussian columns, twice. */
export function orthogonal(n: number, seed: number): Float64Array {
  const normal = normals(seed);
  const q = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) q[i] = normal();
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < j; k++) {
        let dot = 0;
        for (let i = 0; i < n; i++) dot += q[i * n + j] * q[i * n + k];
        for (let i = 0; i < n; i++) q[i * n + j] -= dot * q[i * n + k];
      }
      let norm = 0;
      for (let i = 0; i < n; i++) norm += q[i * n + j] ** 2;
      norm = Math.sqrt(norm);
      for (let i = 0; i < n; i++) q[i * n + j] /= norm;
    }
  }
  return q;
}

/** The number of recurrent blocks (gates plus candidate) for each cell. */
export const BLOCKS: Record<Cell, number> = { vanilla: 1, lstm: 4, gru: 3 };

export interface Weights {
  n: number;
  t: number;
  /** One orthogonal matrix per block, before scaling by rho. */
  q: Float64Array[];
  /** Unit-variance input noise per block, t x n each. */
  eps: Float64Array[];
  /** The readout direction, unit length. */
  w: Float64Array;
}

/** Fixed random matrices and inputs for one cell; only rho, the drive and the bias change. */
export function weights(cell: Cell, n = N, t = T, seed = SEED): Weights {
  const k = BLOCKS[cell];
  const base = seed * 101 + CELLS.indexOf(cell) * 7;
  const q: Float64Array[] = [];
  const eps: Float64Array[] = [];
  for (let b = 0; b < k; b++) {
    q.push(orthogonal(n, base + b));
    const normal = normals(base + 1000 + b);
    const e = new Float64Array(t * n);
    for (let i = 0; i < t * n; i++) e[i] = normal();
    eps.push(e);
  }
  const normal = normals(base + 5000);
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = normal();
  const wn = Math.hypot(...w);
  for (let i = 0; i < n; i++) w[i] /= wn;
  return { n, t, q, eps, w };
}

const sig = (x: number): number => 1 / (1 + Math.exp(-x));

/** y = rho * Q x */
function matvec(q: Float64Array, rho: number, x: ArrayLike<number>, n: number, out: Float64Array): Float64Array {
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) s += q[i * n + j] * x[j];
    out[i] = rho * s;
  }
  return out;
}

/** y = rho * Q^T x */
function matvecT(q: Float64Array, rho: number, x: ArrayLike<number>, n: number, out: Float64Array): Float64Array {
  out.fill(0);
  for (let i = 0; i < n; i++) {
    const xi = rho * x[i];
    if (xi === 0) continue;
    for (let j = 0; j < n; j++) out[j] += q[i * n + j] * xi;
  }
  return out;
}

export interface Trace {
  /** h_t for t = 0..T (h_0 = 0). */
  h: Float64Array[];
  /** c_t for the LSTM. */
  c: Float64Array[];
  /** Per-step activations kept for the backward pass. */
  acts: Float64Array[][];
}

/**
 * Runs the cell forward from s_start at step `from` (states indexed 0..T, the
 * input at step t, 1-based, is eps[.][(t-1)*n ...]). Returns every state.
 */
export function forward(cell: Cell, wt: Weights, p: Params, h0?: Float64Array, c0?: Float64Array, from = 0): Trace {
  const { n, t: T_, q, eps } = wt;
  const h: Float64Array[] = [h0 ? Float64Array.from(h0) : new Float64Array(n)];
  const c: Float64Array[] = [c0 ? Float64Array.from(c0) : new Float64Array(n)];
  const acts: Float64Array[][] = [[]];
  const tmp = new Float64Array(n);
  for (let s = from + 1; s <= T_; s++) {
    const hp = h[h.length - 1];
    const cp = c[c.length - 1];
    const off = (s - 1) * n;
    const pre = (b: number, x: ArrayLike<number>, bias = 0): Float64Array => {
      const a = new Float64Array(n);
      matvec(q[b], p.rho, x, n, tmp);
      for (let i = 0; i < n; i++) a[i] = tmp[i] + p.drive * eps[b][off + i] + bias;
      return a;
    };
    if (cell === "vanilla") {
      const a = pre(0, hp);
      const hn = a.map(Math.tanh);
      h.push(hn);
      c.push(cp);
      acts.push([hn]);
    } else if (cell === "lstm") {
      const ig = pre(0, hp).map(sig);
      const fg = pre(1, hp, p.bias).map(sig);
      const og = pre(2, hp).map(sig);
      const gg = pre(3, hp).map(Math.tanh);
      const cn = new Float64Array(n);
      const tc = new Float64Array(n);
      const hn = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        cn[i] = fg[i] * cp[i] + ig[i] * gg[i];
        tc[i] = Math.tanh(cn[i]);
        hn[i] = og[i] * tc[i];
      }
      h.push(hn);
      c.push(cn);
      acts.push([ig, fg, og, gg, tc]);
    } else {
      const z = pre(0, hp, -p.bias).map(sig);
      const r = pre(1, hp).map(sig);
      const rh = new Float64Array(n);
      for (let i = 0; i < n; i++) rh[i] = r[i] * hp[i];
      const hc = pre(2, rh).map(Math.tanh);
      const hn = new Float64Array(n);
      for (let i = 0; i < n; i++) hn[i] = (1 - z[i]) * hp[i] + z[i] * hc[i];
      h.push(hn);
      c.push(cp);
      acts.push([z, r, rh, hc]);
    }
  }
  return { h, c, acts };
}

/** L = w . h_T */
export const loss = (wt: Weights, tr: Trace): number => {
  const hT = tr.h[tr.h.length - 1];
  let s = 0;
  for (let i = 0; i < wt.n; i++) s += wt.w[i] * hT[i];
  return s;
};

export interface Grads {
  /** dL/dh_t for t = 0..T. */
  dh: Float64Array[];
  /** dL/dc_t for t = 0..T (zero for cells without c). */
  dc: Float64Array[];
  /** |dL/ds_t| indexed by k = T - t, k = 0..T. */
  norms: number[];
}

/** Hand-written BPTT through the trace. */
export function backward(cell: Cell, wt: Weights, p: Params, tr: Trace): Grads {
  const { n, q } = wt;
  const T_ = tr.h.length - 1;
  const dh: Float64Array[] = new Array(T_ + 1);
  const dc: Float64Array[] = new Array(T_ + 1);
  let gh = Float64Array.from(wt.w);
  let gc = new Float64Array(n);
  dh[T_] = gh;
  dc[T_] = gc;
  const tmp = new Float64Array(n);
  for (let s = T_; s >= 1; s--) {
    const hp = tr.h[s - 1];
    const cp = tr.c[s - 1];
    const nh = new Float64Array(n);
    const nc = new Float64Array(n);
    if (cell === "vanilla") {
      const [hn] = tr.acts[s];
      const da = new Float64Array(n);
      for (let i = 0; i < n; i++) da[i] = gh[i] * (1 - hn[i] * hn[i]);
      matvecT(q[0], p.rho, da, n, nh);
    } else if (cell === "lstm") {
      const [ig, fg, og, gg, tc] = tr.acts[s];
      const dcc = new Float64Array(n);
      const das = [0, 1, 2, 3].map(() => new Float64Array(n));
      for (let i = 0; i < n; i++) {
        dcc[i] = gc[i] + gh[i] * og[i] * (1 - tc[i] * tc[i]);
        das[0][i] = dcc[i] * gg[i] * ig[i] * (1 - ig[i]);
        das[1][i] = dcc[i] * cp[i] * fg[i] * (1 - fg[i]);
        das[2][i] = gh[i] * tc[i] * og[i] * (1 - og[i]);
        das[3][i] = dcc[i] * ig[i] * (1 - gg[i] * gg[i]);
        nc[i] = dcc[i] * fg[i];
      }
      for (let b = 0; b < 4; b++) {
        matvecT(q[b], p.rho, das[b], n, tmp);
        for (let i = 0; i < n; i++) nh[i] += tmp[i];
      }
    } else {
      const [z, r, , hc] = tr.acts[s];
      const dah = new Float64Array(n);
      const daz = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        nh[i] = gh[i] * (1 - z[i]);
        dah[i] = gh[i] * z[i] * (1 - hc[i] * hc[i]);
        daz[i] = gh[i] * (hc[i] - hp[i]) * z[i] * (1 - z[i]);
      }
      const drh = matvecT(q[2], p.rho, dah, n, new Float64Array(n));
      const dar = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        nh[i] += drh[i] * r[i];
        dar[i] = drh[i] * hp[i] * r[i] * (1 - r[i]);
      }
      matvecT(q[0], p.rho, daz, n, tmp);
      for (let i = 0; i < n; i++) nh[i] += tmp[i];
      matvecT(q[1], p.rho, dar, n, tmp);
      for (let i = 0; i < n; i++) nh[i] += tmp[i];
    }
    gh = nh;
    gc = nc;
    dh[s - 1] = gh;
    dc[s - 1] = gc;
  }
  const norms: number[] = [];
  for (let k = 0; k <= T_; k++) {
    const t = T_ - k;
    let s2 = 0;
    for (let i = 0; i < n; i++) s2 += dh[t][i] ** 2 + dc[t][i] ** 2;
    norms.push(Math.sqrt(s2));
  }
  return { dh, dc, norms };
}

export interface Result {
  cell: Cell;
  norms: number[];
  /** Mean |tanh'| or carry factor seen along the way, for the readout. */
  meanCarry: number;
  /** Fraction of hidden units with |h| > 0.95 over all steps. */
  saturated: number;
}

/** Forward and backward for one cell at the given parameters. */
export function run(cell: Cell, p: Params, wt: Weights = weights(cell)): Result {
  const tr = forward(cell, wt, p);
  const g = backward(cell, wt, p, tr);
  let carry = 0;
  let sat = 0;
  let count = 0;
  for (let s = 1; s < tr.h.length; s++) {
    const a = tr.acts[s];
    for (let i = 0; i < wt.n; i++) {
      if (cell === "vanilla") carry += 1 - a[0][i] ** 2;
      else if (cell === "lstm") carry += a[1][i];
      else carry += 1 - a[0][i];
      if (Math.abs(tr.h[s][i]) > 0.95) sat++;
      count++;
    }
  }
  return { cell, norms: g.norms, meanCarry: carry / count, saturated: sat / count };
}

/** The ratio |dL/ds_{T-k}| / |dL/ds_T| at k steps back, floored for plotting. */
export const relative = (r: Result, k: number): number => Math.max(FLOOR, r.norms[k] / r.norms[0]);
