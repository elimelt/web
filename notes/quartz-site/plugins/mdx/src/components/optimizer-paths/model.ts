// Optimizers on a real two-weight logistic regression loss, free of the DOM.
//
// The loss is f(w) = (1/n) sum_i log(1 + exp(-s_i a_i^T w)) over the 569 rows
// of the breast cancer data, with two features per preset, labels s_i = +-1,
// no intercept and no penalty. The same five update rules run in NumPy in
// content/math/optimization/optimizer-experiments/fig_reference.py, which the test
// compares against.

import { FEATURES, STD, Y, Z } from "./data";

export type MethodId = "gd" | "heavy" | "nesterov" | "newton" | "adam";
export const METHODS: { id: MethodId; label: string }[] = [
  { id: "gd", label: "Gradient descent" },
  { id: "heavy", label: "Heavy ball" },
  { id: "nesterov", label: "Nesterov" },
  { id: "adam", label: "Adam" },
  { id: "newton", label: "Newton" },
];

export interface Preset {
  id: string;
  features: [string, string];
  /** true: centered features in their original units; false: z-scores. */
  raw: boolean;
  /** Default step: a multiple of 1/L for the first-order methods, absolute for Adam. */
  stepL: number;
  adam: number;
  beta: number;
  method: MethodId;
}

export const PRESETS: Preset[] = [
  { id: "scaled", features: ["mean area", "mean texture"], raw: false, stepL: 1, adam: 0.1, beta: 0.5, method: "gd" },
  { id: "unscaled", features: ["mean area", "mean texture"], raw: true, stepL: 1, adam: 0.01, beta: 0.9, method: "gd" },
  { id: "correlated", features: ["mean radius", "mean perimeter"], raw: false, stepL: 1, adam: 0.1, beta: 0.9, method: "heavy" },
];

export const presetById = (id?: string): Preset => PRESETS.find((p) => p.id === id) ?? PRESETS[0];

export const TOL = 1e-6;
export const MAX_STEPS = 20000;
/** Gaps at or below this are recorded as reached and the run stops. */
export const FLOOR = 1e-13;

export interface Problem {
  n: number;
  /** Row-major n x 2 design matrix. */
  a: Float64Array;
  s: Float64Array;
  /** Global smoothness constant lambda_max(A^T A) / (4n). */
  L: number;
  wstar: [number, number];
  fstar: number;
  /** Condition number of the Hessian at the optimum. */
  kappa: number;
}

const softplus = (x: number): number => (x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)));

export function loss(p: Problem, w0: number, w1: number): number {
  let sum = 0;
  for (let i = 0; i < p.n; i++) sum += softplus(-p.s[i] * (p.a[2 * i] * w0 + p.a[2 * i + 1] * w1));
  return sum / p.n;
}

export function grad(p: Problem, w0: number, w1: number): [number, number] {
  let g0 = 0;
  let g1 = 0;
  for (let i = 0; i < p.n; i++) {
    const x0 = p.a[2 * i];
    const x1 = p.a[2 * i + 1];
    const z = p.s[i] * (x0 * w0 + x1 * w1);
    const c = p.s[i] / (1 + Math.exp(z));
    g0 -= c * x0;
    g1 -= c * x1;
  }
  return [g0 / p.n, g1 / p.n];
}

export function hessian(p: Problem, w0: number, w1: number): [number, number, number] {
  let h00 = 0;
  let h01 = 0;
  let h11 = 0;
  for (let i = 0; i < p.n; i++) {
    const x0 = p.a[2 * i];
    const x1 = p.a[2 * i + 1];
    const q = 1 / (1 + Math.exp(-(x0 * w0 + x1 * w1)));
    const d = q * (1 - q);
    h00 += d * x0 * x0;
    h01 += d * x0 * x1;
    h11 += d * x1 * x1;
  }
  return [h00 / p.n, h01 / p.n, h11 / p.n];
}

/** Eigenvalues (small, large) of the symmetric 2 x 2 matrix [[a, b], [b, c]]. */
export function eig2(a: number, b: number, c: number): [number, number] {
  const m = (a + c) / 2;
  const r = Math.hypot((a - c) / 2, b);
  return [m - r, m + r];
}

/** One damped Newton step: the full step, halved until the Armijo condition holds. */
export function newtonStep(p: Problem, w0: number, w1: number): [number, number] {
  const [g0, g1] = grad(p, w0, w1);
  const [h00, h01, h11] = hessian(p, w0, w1);
  const det = h00 * h11 - h01 * h01;
  const d0 = -(h11 * g0 - h01 * g1) / det;
  const d1 = -(-h01 * g0 + h00 * g1) / det;
  const f0 = loss(p, w0, w1);
  const slope = g0 * d0 + g1 * d1;
  let t = 1;
  for (let k = 0; k < 30; k++) {
    if (loss(p, w0 + t * d0, w1 + t * d1) <= f0 + 1e-4 * t * slope) break;
    t /= 2;
  }
  return [w0 + t * d0, w1 + t * d1];
}

const cache = new Map<string, Problem>();

export function problem(preset: Preset): Problem {
  const hit = cache.get(preset.id);
  if (hit) return hit;
  const n = Y.length;
  const k0 = FEATURES.indexOf(preset.features[0] as (typeof FEATURES)[number]);
  const k1 = FEATURES.indexOf(preset.features[1] as (typeof FEATURES)[number]);
  const c0 = preset.raw ? STD[k0] : 1;
  const c1 = preset.raw ? STD[k1] : 1;
  const a = new Float64Array(2 * n);
  const s = new Float64Array(n);
  let s00 = 0;
  let s01 = 0;
  let s11 = 0;
  for (let i = 0; i < n; i++) {
    a[2 * i] = Z[preset.features[0]][i] * c0;
    a[2 * i + 1] = Z[preset.features[1]][i] * c1;
    s[i] = Y[i] === "1" ? 1 : -1;
    s00 += a[2 * i] * a[2 * i];
    s01 += a[2 * i] * a[2 * i + 1];
    s11 += a[2 * i + 1] * a[2 * i + 1];
  }
  const L = eig2(s00, s01, s11)[1] / (4 * n);
  const p: Problem = { n, a, s, L, wstar: [0, 0], fstar: 0, kappa: 1 };
  let w: [number, number] = [0, 0];
  for (let k = 0; k < 60; k++) w = newtonStep(p, w[0], w[1]);
  p.wstar = w;
  p.fstar = loss(p, w[0], w[1]);
  const [lo, hi] = eig2(...hessian(p, w[0], w[1]));
  p.kappa = hi / lo;
  cache.set(preset.id, p);
  return p;
}

export interface Run {
  /** Iterates w_0, w_1, ... flattened as [w0_0, w1_0, w0_1, w1_1, ...]. */
  path: number[];
  /** f(w_k) - f* for each recorded iterate. */
  gaps: number[];
  /** First k with f(w_k) - f* <= TOL, or null. */
  hit: number | null;
  diverged: boolean;
}

/**
 * Runs one method from w = 0. alpha is the step size (absolute, already
 * divided by L for the first-order methods); beta is the momentum. Newton
 * ignores both. Stops at MAX_STEPS, when the gap reaches FLOOR, or on
 * divergence.
 */
export function run(p: Problem, method: MethodId, alpha: number, beta: number, maxSteps = MAX_STEPS): Run {
  let w0 = 0;
  let w1 = 0;
  let v0 = 0;
  let v1 = 0;
  let m0 = 0;
  let m1 = 0;
  let q0 = 0;
  let q1 = 0;
  let b1t = 1;
  let b2t = 1;
  const path = [0, 0];
  const gaps = [loss(p, 0, 0) - p.fstar];
  let hit: number | null = null;
  for (let k = 1; k <= maxSteps; k++) {
    if (method === "gd") {
      const [g0, g1] = grad(p, w0, w1);
      w0 -= alpha * g0;
      w1 -= alpha * g1;
    } else if (method === "heavy") {
      const [g0, g1] = grad(p, w0, w1);
      v0 = beta * v0 - alpha * g0;
      v1 = beta * v1 - alpha * g1;
      w0 += v0;
      w1 += v1;
    } else if (method === "nesterov") {
      const [g0, g1] = grad(p, w0 + beta * v0, w1 + beta * v1);
      v0 = beta * v0 - alpha * g0;
      v1 = beta * v1 - alpha * g1;
      w0 += v0;
      w1 += v1;
    } else if (method === "newton") {
      [w0, w1] = newtonStep(p, w0, w1);
    } else {
      const [g0, g1] = grad(p, w0, w1);
      m0 = 0.9 * m0 + 0.1 * g0;
      m1 = 0.9 * m1 + 0.1 * g1;
      q0 = 0.999 * q0 + 0.001 * g0 * g0;
      q1 = 0.999 * q1 + 0.001 * g1 * g1;
      b1t *= 0.9;
      b2t *= 0.999;
      w0 -= (alpha * (m0 / (1 - b1t))) / (Math.sqrt(q0 / (1 - b2t)) + 1e-8);
      w1 -= (alpha * (m1 / (1 - b1t))) / (Math.sqrt(q1 / (1 - b2t)) + 1e-8);
    }
    const gap = loss(p, w0, w1) - p.fstar;
    if (!Number.isFinite(gap) || gap > 1e6) return { path, gaps, hit, diverged: true };
    path.push(w0, w1);
    gaps.push(gap);
    if (hit === null && gap <= TOL) hit = k;
    if (gap <= FLOOR) break;
  }
  return { path, gaps, hit, diverged: false };
}

// ------------------------------------------------------------------ plotting

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** A plot window around the start (0, 0) and the optimum, with a margin. */
export function boxFor(p: Problem): Box {
  const [a, b] = p.wstar;
  const pad = 0.35;
  const dx = Math.abs(a) || 1;
  const dy = Math.abs(b) || 1;
  return {
    x0: Math.min(0, a) - pad * dx,
    x1: Math.max(0, a) + pad * dx,
    y0: Math.min(0, b) - pad * dy,
    y1: Math.max(0, b) + pad * dy,
  };
}

/** Loss on an (nx + 1) x (ny + 1) grid over the box, row-major from y0. */
export function grid(p: Problem, box: Box, nx: number, ny: number): Float64Array {
  const out = new Float64Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) {
    const y = box.y0 + ((box.y1 - box.y0) * j) / ny;
    for (let i = 0; i <= nx; i++) out[j * (nx + 1) + i] = loss(p, box.x0 + ((box.x1 - box.x0) * i) / nx, y);
  }
  return out;
}

/**
 * Marching squares: the segments of the level set {f = level} on the grid,
 * in grid coordinates (0..nx, 0..ny), as [xa, ya, xb, yb] quadruples.
 */
export function contour(values: Float64Array, nx: number, ny: number, level: number): number[] {
  const seg: number[] = [];
  const at = (i: number, j: number) => values[j * (nx + 1) + i];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const c = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const corners: [number, number][] = [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ];
      const pts: number[] = [];
      for (let e = 0; e < 4; e++) {
        const va = c[e];
        const vb = c[(e + 1) % 4];
        if (va < level !== vb < level) {
          const t = (level - va) / (vb - va);
          const [xa, ya] = corners[e];
          const [xb, yb] = corners[(e + 1) % 4];
          pts.push(xa + t * (xb - xa), ya + t * (yb - ya));
        }
      }
      // Two crossings make one segment; four (a saddle cell) make two.
      for (let k = 0; k + 3 < pts.length; k += 4) seg.push(pts[k], pts[k + 1], pts[k + 2], pts[k + 3]);
    }
  }
  return seg;
}

/** Loss levels drawn as contours: f* plus log-spaced gaps. */
export const LEVEL_GAPS = [0.001, 0.003, 0.01, 0.03, 0.1, 0.3];

/**
 * Slider position (0..100) to step size, per method: alpha * L runs from 0.1
 * to 10^1.5 for the first-order methods (40 is alpha = 1/L), and alpha from
 * 10^-4 to 1 for Adam (50 is 0.01, 75 is 0.1).
 */
export function stepFromSlider(method: MethodId, t: number, L: number): number {
  if (method === "adam") return 10 ** (-4 + t / 25);
  return 10 ** (-1 + t / 40) / L;
}

export function sliderFromStep(method: MethodId, alpha: number, L: number): number {
  if (method === "adam") return Math.round((Math.log10(alpha) + 4) * 25);
  return Math.round((Math.log10(alpha * L) + 1) * 40);
}
