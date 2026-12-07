// Forward- and reverse-mode accumulation on a two-layer network, free of the
// DOM. The network is
//
//   a = W₁x + b₁ (ℝ³),  h = tanh(a),  z = W₂h + b₂ (ℝ³),  L = −log softmax(z)_k,
//
// with x ∈ ℝ⁴. The differentiated function is either the scalar loss
// f(x) = L (m = 1) or the logits f(x) = z (m = 3). Forward mode pushes one
// tangent ẋ = eⱼ through the chain per pass and fills one column of the
// m × 4 Jacobian; reverse mode pulls one adjoint back per pass and fills one
// row. Every step is a Jacobian-vector or vector-Jacobian product computed
// from the layer's rule, never from a materialized local Jacobian.

import { mulberry32 } from "../../shared/random";

export const N_IN = 4;
export const N_HID = 3;
export const N_OUT = 3;

export type Mode = "forward" | "reverse";
export type Output = "loss" | "logits";
export type NodeId = "x" | "a" | "h" | "z" | "L";
export type Vec = number[];
export type Mat = number[][];

export interface Net {
  W1: Mat;
  b1: Vec;
  W2: Mat;
  b2: Vec;
  x: Vec;
  /** target class, 0-based */
  k: number;
}

export interface Primal {
  a: Vec;
  h: Vec;
  z: Vec;
  s: Vec;
  L: number;
}

export interface Step {
  /** 0-based pass index */
  pass: number;
  node: NodeId;
  /** the tangent (forward) or adjoint (reverse) of node after this step */
  vec: Vec;
  /** the rule applied, in the figure's notation */
  rule: string;
  /** the Jacobian entries this step completes, if it ends a pass */
  writes?: { cells: [number, number][]; values: number[] };
}

export interface Run {
  net: Net;
  mode: Mode;
  output: Output;
  primal: Primal;
  m: number;
  passes: number;
  steps: Step[];
  /** the Jacobian assembled from all passes, m × 4 */
  jacobian: Mat;
  /** reverse mode on the loss: parameter gradients from the same backward pass */
  params?: { W1: Mat; b1: Vec; W2: Mat; b2: Vec };
}

// ---------- small linear algebra ----------

export const matvec = (A: Mat, v: Vec): Vec => A.map((row) => row.reduce((acc, a, j) => acc + a * v[j], 0));
export const matTvec = (A: Mat, u: Vec): Vec => A[0].map((_, j) => A.reduce((acc, row, i) => acc + row[j] * u[i], 0));
export const add = (u: Vec, v: Vec): Vec => u.map((x, i) => x + v[i]);
export const dot = (u: Vec, v: Vec): number => u.reduce((acc, x, i) => acc + x * v[i], 0);
export const outer = (u: Vec, v: Vec): Mat => u.map((a) => v.map((b) => a * b));
export const basis = (n: number, j: number): Vec => Array.from({ length: n }, (_, i) => (i === j ? 1 : 0));

export function softmax(z: Vec): Vec {
  const mx = Math.max(...z);
  const e = z.map((v) => Math.exp(v - mx));
  const t = e.reduce((p, q) => p + q, 0);
  return e.map((v) => v / t);
}

/** −log softmax(z)_k, computed as logsumexp(z) − z_k. */
export function crossEntropy(z: Vec, k: number): number {
  const mx = Math.max(...z);
  return mx + Math.log(z.reduce((acc, v) => acc + Math.exp(v - mx), 0)) - z[k];
}

export function primal(net: Net): Primal {
  const a = add(matvec(net.W1, net.x), net.b1);
  const h = a.map(Math.tanh);
  const z = add(matvec(net.W2, h), net.b2);
  return { a, h, z, s: softmax(z), L: crossEntropy(z, net.k) };
}

/** The differentiated function: L or z as a vector. */
export function evaluate(net: Net, output: Output): Vec {
  const p = primal(net);
  return output === "loss" ? [p.L] : p.z;
}

// ---------- a seeded network ----------

function gaussian(rand: () => number): () => number {
  return () => {
    const u = 1 - rand();
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
}

/** A small random network; values rounded to two decimals so the figure can print them exactly. */
export function makeNet(seed: number): Net {
  const g = gaussian(mulberry32(seed));
  const r = (scale: number) => Math.round(g() * scale * 100) / 100;
  const mat = (rows: number, cols: number, scale: number) =>
    Array.from({ length: rows }, () => Array.from({ length: cols }, () => r(scale)));
  return {
    W1: mat(N_HID, N_IN, 0.7),
    b1: Array.from({ length: N_HID }, () => r(0.3)),
    W2: mat(N_OUT, N_HID, 1.2),
    b2: Array.from({ length: N_OUT }, () => r(0.3)),
    x: Array.from({ length: N_IN }, () => r(1)),
    k: Math.floor(mulberry32(seed ^ 0x9e3779b9)() * N_OUT),
  };
}

// ---------- the two modes ----------

const SUB = "₁₂₃₄";

export function forwardSteps(net: Net, output: Output, P: Primal): Step[] {
  const steps: Step[] = [];
  const g = P.s.map((v, i) => v - (i === net.k ? 1 : 0)); // ∂L/∂z, as a row
  for (let j = 0; j < N_IN; j++) {
    const xd = basis(N_IN, j);
    steps.push({ pass: j, node: "x", vec: xd, rule: `seed ẋ = e${SUB[j]}` });
    const ad = matvec(net.W1, xd);
    steps.push({ pass: j, node: "a", vec: ad, rule: "ȧ = W₁ẋ" });
    const hd = ad.map((v, i) => (1 - P.h[i] * P.h[i]) * v);
    steps.push({ pass: j, node: "h", vec: hd, rule: "ḣ = (1 − h⊙h) ⊙ ȧ" });
    const zd = matvec(net.W2, hd);
    if (output === "logits") {
      steps.push({
        pass: j,
        node: "z",
        vec: zd,
        rule: "ż = W₂ḣ",
        writes: { cells: zd.map((_, i) => [i, j] as [number, number]), values: zd },
      });
    } else {
      steps.push({ pass: j, node: "z", vec: zd, rule: "ż = W₂ḣ" });
      const Ld = dot(g, zd);
      steps.push({ pass: j, node: "L", vec: [Ld], rule: "L̇ = (s − y)ᵀż", writes: { cells: [[0, j]], values: [Ld] } });
    }
  }
  return steps;
}

export function reverseSteps(net: Net, output: Output, P: Primal): { steps: Step[]; params?: Run["params"] } {
  const steps: Step[] = [];
  const m = output === "loss" ? 1 : N_OUT;
  let params: Run["params"];
  for (let i = 0; i < m; i++) {
    let zb: Vec;
    if (output === "loss") {
      steps.push({ pass: i, node: "L", vec: [1], rule: "seed L̄ = 1" });
      zb = P.s.map((v, c) => v - (c === net.k ? 1 : 0));
      steps.push({ pass: i, node: "z", vec: zb, rule: "z̄ = (s − y) L̄" });
    } else {
      zb = basis(N_OUT, i);
      steps.push({ pass: i, node: "z", vec: zb, rule: `seed z̄ = e${SUB[i]}` });
    }
    const hb = matTvec(net.W2, zb);
    steps.push({ pass: i, node: "h", vec: hb, rule: "h̄ = W₂ᵀz̄" });
    const ab = hb.map((v, c) => (1 - P.h[c] * P.h[c]) * v);
    steps.push({ pass: i, node: "a", vec: ab, rule: "ā = (1 − h⊙h) ⊙ h̄" });
    const xb = matTvec(net.W1, ab);
    steps.push({
      pass: i,
      node: "x",
      vec: xb,
      rule: "x̄ = W₁ᵀā",
      writes: { cells: xb.map((_, j) => [i, j] as [number, number]), values: xb },
    });
    if (output === "loss") params = { W1: outer(ab, net.x), b1: ab, W2: outer(zb, P.h), b2: zb };
  }
  return { steps, params };
}

export function solve(net: Net, mode: Mode, output: Output): Run {
  const P = primal(net);
  const m = output === "loss" ? 1 : N_OUT;
  let steps: Step[];
  let params: Run["params"];
  if (mode === "forward") steps = forwardSteps(net, output, P);
  else ({ steps, params } = reverseSteps(net, output, P));
  const jacobian = Array.from({ length: m }, () => Array<number>(N_IN).fill(NaN));
  for (const s of steps) s.writes?.cells.forEach(([r, c], q) => (jacobian[r][c] = s.writes!.values[q]));
  return { net, mode, output, primal: P, m, passes: mode === "forward" ? N_IN : m, steps, jacobian, params };
}

// ---------- the state after k steps ----------

export interface State {
  /** number of steps taken, 0..steps.length */
  k: number;
  /** the tangent or adjoint shown at each node, from the current pass */
  vecs: Partial<Record<NodeId, Vec>>;
  /** the Jacobian so far; NaN where not yet computed */
  jac: Mat;
  /** cells written by the latest step */
  fresh: [number, number][];
  /** passes finished */
  done: number;
  last: Step | null;
}

export function stateAt(run: Run, k: number): State {
  const jac = Array.from({ length: run.m }, () => Array<number>(N_IN).fill(NaN));
  let vecs: Partial<Record<NodeId, Vec>> = {};
  let done = 0;
  let fresh: [number, number][] = [];
  let pass = -1;
  for (let q = 0; q < k; q++) {
    const s = run.steps[q];
    if (s.pass !== pass) {
      vecs = {};
      pass = s.pass;
    }
    vecs[s.node] = s.vec;
    fresh = [];
    if (s.writes) {
      s.writes.cells.forEach(([r, c], i) => (jac[r][c] = s.writes!.values[i]));
      fresh = s.writes.cells;
      done += 1;
    }
  }
  return { k, vecs, jac, fresh, done, last: k > 0 ? run.steps[k - 1] : null };
}

/** The step count at which the pass containing step k (or the next pass) ends. */
export function endOfPass(run: Run, k: number): number {
  for (let q = k; q < run.steps.length; q++) if (run.steps[q].writes) return q + 1;
  return run.steps.length;
}

// ---------- the finite-difference check ----------

export const FD_H = 1e-5;

/** Central-difference Jacobian of f with respect to x, m × 4. */
export function fdJacobian(net: Net, output: Output, h = FD_H): Mat {
  const cols: Vec[] = [];
  for (let j = 0; j < N_IN; j++) {
    const plus = { ...net, x: net.x.map((v, i) => (i === j ? v + h : v)) };
    const minus = { ...net, x: net.x.map((v, i) => (i === j ? v - h : v)) };
    const fp = evaluate(plus, output);
    const fm = evaluate(minus, output);
    cols.push(fp.map((v, i) => (v - fm[i]) / (2 * h)));
  }
  return cols[0].map((_, i) => cols.map((c) => c[i]));
}

/** Central differences of L with respect to every weight and bias. */
export function fdParams(net: Net, h = FD_H): { W1: Mat; b1: Vec; W2: Mat; b2: Vec } {
  const L = (n: Net) => primal(n).L;
  const bump = (key: "W1" | "W2", i: number, j: number, d: number): Net => {
    const M = net[key].map((row, r) => row.map((v, c) => (r === i && c === j ? v + d : v)));
    return { ...net, [key]: M };
  };
  const bumpv = (key: "b1" | "b2", i: number, d: number): Net => ({ ...net, [key]: net[key].map((v, r) => (r === i ? v + d : v)) });
  const dM = (key: "W1" | "W2") => net[key].map((row, i) => row.map((_, j) => (L(bump(key, i, j, h)) - L(bump(key, i, j, -h))) / (2 * h)));
  const dv = (key: "b1" | "b2") => net[key].map((_, i) => (L(bumpv(key, i, h)) - L(bumpv(key, i, -h))) / (2 * h));
  return { W1: dM("W1"), b1: dv("b1"), W2: dM("W2"), b2: dv("b2") };
}

/** Largest |a − b| over the entries computed so far, relative to the largest |b|. */
export function maxRelErr(a: number[], b: number[]): number {
  let num = 0;
  let den = 0;
  a.forEach((v, i) => {
    if (Number.isNaN(v)) return;
    num = Math.max(num, Math.abs(v - b[i]));
    den = Math.max(den, Math.abs(b[i]));
  });
  return den > 0 ? num / den : num;
}

export const flatParams = (p: { W1: Mat; b1: Vec; W2: Mat; b2: Vec }): number[] => [...p.W1.flat(), ...p.b1, ...p.W2.flat(), ...p.b2];
export const N_PARAMS = N_HID * N_IN + N_HID + N_OUT * N_HID + N_OUT;

// ---------- presets ----------

export const DEFAULT_SEED = 3;
export const startMode = (v: unknown): Mode => (v === "reverse" ? "reverse" : "forward");
export const startOutput = (v: unknown): Output => (v === "logits" ? "logits" : "loss");
