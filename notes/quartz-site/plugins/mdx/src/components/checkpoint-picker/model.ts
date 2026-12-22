// The checkpoint picker, free of the DOM. The reader marks which of the 16
// layers keep their input as a checkpoint; each marked layer starts a
// segment that runs to the next mark (or the last layer), and its layers'
// activations are dropped in the forward pass and recomputed, one segment at
// a time, in the backward pass. Layers before the first mark are not
// checkpointed and keep their activations.
//
// Sizes come from segments.json (the 16-layer BF16 Llama-style model at
// b = 4, s = 512, h = 256): alpha is one layer's saved activations and beta
// one segment input. The memory curve is the model of Chen et al. (Sec. 4.3)
// that the note tests, applied step by step:
//   forward, layer l:    + alpha if l is before the first mark, + beta if l is marked;
//   backward, segment j (last first): + alpha per recomputed layer, then
//                        - alpha per layer as its backward runs, then - beta;
//   then the unmarked prefix: - alpha per layer.
// Its peak is p*alpha + max_j (j*beta + L_j*alpha), which for k equal
// segments is k*beta + (L/k)*alpha, the formula the note gives.

import seg from "../../../../../../content/ml/training-systems/distributed/memory-of-a-training-step/segments.json";

export interface Row {
  k: number;
  peak: number;
  model: number;
  loss: number;
}

export const DATA = seg as unknown as { config: Record<string, number>; alpha: number; beta: number; rows: Row[] };
export const L: number = DATA.config.L;
export const ALPHA: number = DATA.alpha;
export const BETA: number = DATA.beta;
export const MiB = 1024 * 1024;

export type Marks = boolean[];

export const noMarks = (): Marks => new Array(L).fill(false);

/** k equal segments: marks at layers 0, L/k, 2L/k, ... (k = 0: none). */
export function uniform(k: number): Marks {
  const m = noMarks();
  if (k > 0) for (let j = 0; j < k; j++) m[(j * L) / k] = true;
  return m;
}

export interface Segment {
  start: number;
  end: number;
}

export function segments(marks: Marks): { prefix: number; segs: Segment[] } {
  const starts = marks.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  if (!starts.length) return { prefix: marks.length, segs: [] };
  const segs = starts.map((s, j) => ({ start: s, end: j + 1 < starts.length ? starts[j + 1] : marks.length }));
  return { prefix: starts[0], segs };
}

export type Phase = "forward" | "recompute" | "backward";

export interface Step {
  phase: Phase;
  layer: number;
  /** Live activation bytes after this step. */
  bytes: number;
}

/** Live activation bytes after every step of one forward and backward pass. */
export function curve(marks: Marks, alpha = ALPHA, beta = BETA): Step[] {
  const n = marks.length;
  const { prefix, segs } = segments(marks);
  const out: Step[] = [];
  let live = 0;
  for (let l = 0; l < n; l++) {
    if (l < prefix) live += alpha;
    else if (marks[l]) live += beta;
    out.push({ phase: "forward", layer: l, bytes: live });
  }
  for (let j = segs.length - 1; j >= 0; j--) {
    const { start, end } = segs[j];
    for (let l = start; l < end; l++) {
      live += alpha;
      out.push({ phase: "recompute", layer: l, bytes: live });
    }
    for (let l = end - 1; l >= start; l--) {
      live -= alpha;
      if (l === start) live -= beta;
      out.push({ phase: "backward", layer: l, bytes: live });
    }
  }
  for (let l = prefix - 1; l >= 0; l--) {
    live -= alpha;
    out.push({ phase: "backward", layer: l, bytes: live });
  }
  return out;
}

export interface Summary {
  checkpoints: number;
  peak: number;
  /** Index into the curve where the peak is first reached. */
  peakStep: number;
  /** Layers run a second time in the backward pass. */
  recomputed: number;
  segs: Segment[];
  prefix: number;
}

export function summarize(marks: Marks, alpha = ALPHA, beta = BETA): Summary {
  const c = curve(marks, alpha, beta);
  let peakStep = 0;
  c.forEach((s, i) => {
    if (s.bytes > c[peakStep].bytes) peakStep = i;
  });
  const { prefix, segs } = segments(marks);
  return {
    checkpoints: segs.length,
    peak: c[peakStep].bytes,
    peakStep,
    recomputed: marks.length - prefix,
    segs,
    prefix,
  };
}

/** The closed form of the curve's peak. */
export function peakFormula(marks: Marks, alpha = ALPHA, beta = BETA): number {
  const { prefix, segs } = segments(marks);
  if (!segs.length) return marks.length * alpha;
  return prefix * alpha + Math.max(...segs.map((s, j) => (j + 1) * beta + (s.end - s.start) * alpha));
}

/**
 * The lowest peak reachable with exactly c checkpoints, and one placement
 * that reaches it, by dynamic programming over (first layer, segment number):
 * best(i, j) = min over e of max(j*beta + (e - i)*alpha, best(e, j + 1)).
 */
export function best(c: number, n = L, alpha = ALPHA, beta = BETA): { peak: number; marks: Marks } {
  if (c === 0) return { peak: n * alpha, marks: new Array(n).fill(false) };
  // f[j][i]: lowest max over segments j..c covering layers i..n-1 with exactly c - j + 1 segments.
  const INF = Infinity;
  const f: number[][] = Array.from({ length: c + 2 }, () => new Array(n + 1).fill(INF));
  const choice: number[][] = Array.from({ length: c + 2 }, () => new Array(n + 1).fill(-1));
  f[c + 1][n] = 0;
  for (let j = c; j >= 1; j--) {
    for (let i = n - 1; i >= 0; i--) {
      for (let e = i + 1; e <= n; e++) {
        if (f[j + 1][e] === INF) continue;
        const v = Math.max(j * beta + (e - i) * alpha, f[j + 1][e]);
        if (v < f[j][i]) {
          f[j][i] = v;
          choice[j][i] = e;
        }
      }
    }
  }
  let bestPeak = INF;
  let bestPrefix = -1;
  for (let p = 0; p < n; p++) {
    if (f[1][p] === INF) continue;
    const v = p * alpha + f[1][p];
    if (v < bestPeak) {
      bestPeak = v;
      bestPrefix = p;
    }
  }
  const marks: Marks = new Array(n).fill(false);
  let i = bestPrefix;
  for (let j = 1; j <= c; j++) {
    marks[i] = true;
    i = choice[j][i];
  }
  return { peak: bestPeak, marks };
}

/** The measured peak exceeds the model by a constant once any layer is checkpointed. */
export function measuredOffset(): number {
  const rows = DATA.rows.filter((r) => r.k > 0);
  return rows.reduce((a, r) => a + (r.peak - r.model), 0) / rows.length;
}
