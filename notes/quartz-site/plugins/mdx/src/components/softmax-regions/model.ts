// Multinomial logistic regression on two count features, free of the DOM.
// A review is a point (n+, n-) with a gold class; its feature vector is
// phi = (n+, n-, 1), the last entry the bias feature, as in the note's
// example. Training is plain gradient descent on the summed cross-entropy
// plus an optional L2 penalty lambda * sum_y |w_y|^2 (the bias weight
// included), the objective the note writes down.

import { feasible } from "./lp";

export const CLASSES = ["pos", "neg", "neu"] as const;
export type Cls = 0 | 1 | 2;

export interface Pt {
  x: number;
  y: number;
  c: Cls;
}

/** Three rows (pos, neg, neu), each (w for n+, w for n-, bias). */
export type Weights = number[][];

export const NOTE_W: Weights = [
  [2, -1.5, 0],
  [-1.5, 2, 0],
  [0, 0, 1],
];

/** The note's review "great acting, awful ending, great score", gold label neutral. */
export const NOTE_REVIEW: Pt = { x: 2, y: 1, c: 2 };

export const LAMBDA = 0.5;
export const MAX = 6;

/**
 * The opening training set. The reviews are placed for illustration; the
 * neutral review at (2, 1) is the note's example. Two reviews disagree with
 * their word counts, a negative one at (2, 0) and a positive one at (0, 1),
 * so the classes overlap and the unpenalized loss has a minimum. Without
 * those two the classes are separable.
 */
export const OPENING: Pt[] = [
  { x: 3, y: 0, c: 0 },
  { x: 4, y: 1, c: 0 },
  { x: 5, y: 1, c: 0 },
  { x: 4, y: 2, c: 0 },
  { x: 5, y: 3, c: 0 },
  { x: 0, y: 1, c: 0 },
  { x: 0, y: 3, c: 1 },
  { x: 1, y: 4, c: 1 },
  { x: 0, y: 5, c: 1 },
  { x: 2, y: 4, c: 1 },
  { x: 1, y: 5, c: 1 },
  { x: 2, y: 0, c: 1 },
  { x: 0, y: 0, c: 2 },
  { x: 1, y: 0, c: 2 },
  { x: 1, y: 1, c: 2 },
  { x: 2, y: 2, c: 2 },
  NOTE_REVIEW,
];

export const phi = (p: { x: number; y: number }): number[] => [p.x, p.y, 1];

export function scores(W: Weights, x: number, y: number): number[] {
  return W.map((w) => w[0] * x + w[1] * y + w[2]);
}

export function softmax(z: number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

export const probs = (W: Weights, x: number, y: number): number[] => softmax(scores(W, x, y));

export function loss(W: Weights, pts: Pt[], lambda: number): number {
  let L = 0;
  for (const p of pts) {
    const z = scores(W, p.x, p.y);
    const m = Math.max(...z);
    const lse = m + Math.log(z.reduce((s, v) => s + Math.exp(v - m), 0));
    L += lse - z[p.c];
  }
  return L + lambda * sqNorm(W);
}

/** Gradient of the loss: sum_i (p(k|x_i) - [y_i = k]) phi(x_i), plus 2 lambda w_k. */
export function grad(W: Weights, pts: Pt[], lambda: number): Weights {
  const G = W.map((w) => w.map((v) => 2 * lambda * v));
  for (const p of pts) {
    const pr = probs(W, p.x, p.y);
    const f = phi(p);
    for (let k = 0; k < 3; k++) {
      const g = pr[k] - (k === p.c ? 1 : 0);
      for (let j = 0; j < 3; j++) G[k][j] += g * f[j];
    }
  }
  return G;
}

export const sqNorm = (W: Weights): number => W.reduce((s, w) => s + w.reduce((t, v) => t + v * v, 0), 0);
export const norm = (W: Weights): number => Math.sqrt(sqNorm(W));

/**
 * A step size that always lowers the loss: the inverse of a bound on the
 * Hessian's largest eigenvalue. Each example's block is
 * (diag(p) - p p^T) kron (phi phi^T), whose norm is at most |phi|^2 / 2.
 */
export function stepSize(pts: Pt[], lambda: number): number {
  const L = pts.reduce((s, p) => s + 0.5 * (p.x * p.x + p.y * p.y + 1), 0) + 2 * lambda;
  return 1 / Math.max(L, 1e-9);
}

export function step(W: Weights, pts: Pt[], lambda: number, eta: number): Weights {
  const G = grad(W, pts, lambda);
  return W.map((w, k) => w.map((v, j) => v - eta * G[k][j]));
}

export const gradNorm = (W: Weights, pts: Pt[], lambda: number): number => norm(grad(W, pts, lambda));

/** Adds the same vector to every class's weights. */
export const shift = (W: Weights, v: number[]): Weights => W.map((w) => w.map((x, j) => x + v[j]));

/**
 * Strict linear separability of the labelled reviews, decided by linear
 * programming: is there W with (w_y - w_k) . phi_i >= 1 for every review i
 * and every other class k? Classes with no reviews impose nothing.
 */
export function separable(pts: Pt[]): boolean {
  if (pts.length === 0) return true;
  const G = rows(pts);
  return feasible(G, new Array<number>(G.length).fill(1)).ok;
}

/** One row per review and other class: the coefficients of (w_y - w_k) . phi_i in W. */
function rows(pts: Pt[]): number[][] {
  const G: number[][] = [];
  for (const p of pts) {
    const f = phi(p);
    for (let k = 0; k < 3; k++) {
      if (k === p.c) continue;
      const row = new Array<number>(9).fill(0);
      for (let j = 0; j < 3; j++) {
        row[p.c * 3 + j] += f[j];
        row[k * 3 + j] -= f[j];
      }
      G.push(row);
    }
  }
  return G;
}

/**
 * Does the unpenalized loss attain its minimum? It does not exactly when some
 * direction D (not a common shift) has (d_y - d_k) . phi_i >= 0 for every
 * review i and other class k, with at least one strict: moving along D then
 * lowers every term or leaves it unchanged, so the loss decreases toward its
 * infimum without reaching it (complete or quasi-complete separation, Albert
 * and Anderson 1984). Decided by linear programming.
 */
export function hasMinimizer(pts: Pt[]): boolean {
  if (pts.length === 0) return false;
  const G = rows(pts);
  const total = new Array<number>(9).fill(0);
  for (const r of G) for (let j = 0; j < 9; j++) total[j] += r[j];
  return !feasible([...G, total], [...new Array<number>(G.length).fill(0), 1]).ok;
}

export const ITER_CAP = 100000;
export const TOL = 1e-6;

/** One training run's state, advanced in chunks so the browser can draw between them. */
export interface Run {
  W: Weights;
  iter: number;
  eta: number;
  done: boolean;
  /** (iteration, |W|) samples on a logarithmic grid of iterations. */
  trace: Array<[number, number]>;
}

export function startRun(W: Weights, pts: Pt[], lambda: number): Run {
  return { W: W.map((w) => [...w]), iter: 0, eta: stepSize(pts, lambda), done: false, trace: [[0, norm(W)]] };
}

const bucket = (i: number) => Math.floor(Math.log10(i) * 60);

export function advance(run: Run, pts: Pt[], lambda: number, steps: number): Run {
  let { W, iter } = run;
  const trace = run.trace;
  let done = run.done;
  for (let s = 0; s < steps && !done; s++) {
    W = step(W, pts, lambda, run.eta);
    iter++;
    if (iter === 1 || bucket(iter) !== bucket(iter - 1)) trace.push([iter, norm(W)]);
    if (iter % 50 === 0 && gradNorm(W, pts, lambda) < TOL) done = true;
    if (iter >= ITER_CAP) done = true;
  }
  if (done && trace[trace.length - 1][0] !== iter) trace.push([iter, norm(W)]);
  return { W, iter, eta: run.eta, done, trace };
}

export function train(W: Weights, pts: Pt[], lambda: number): Run {
  return advance(startRun(W, pts, lambda), pts, lambda, ITER_CAP);
}

/** Groups reviews by lattice point, for drawing stacked points. */
export function stacks(pts: Pt[]): Map<string, number[]> {
  const m = new Map<string, number[]>();
  pts.forEach((p, i) => {
    const k = `${p.x},${p.y}`;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(i);
  });
  return m;
}
