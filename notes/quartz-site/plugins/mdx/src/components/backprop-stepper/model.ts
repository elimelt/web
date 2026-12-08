// Backpropagation through a 4-4-3 ReLU network, unit by unit, free of the DOM.
//
//   z₁ = W₁x + b₁,  a₁ = max(0, z₁),  z₂ = W₂a₁ + b₂,  ŷ = softmax(z₂),
//   L = −log ŷ_c,
//
// with the weights of a network trained on iris (data.ts). The backward pass
// is the note's: δ₂ = ŷ − y, ∂L/∂W₂ = δ₂a₁ᵀ, δ₁ = (W₂ᵀδ₂) ⊙ 1[z₁ > 0],
// ∂L/∂W₁ = δ₁xᵀ, and ∂L/∂x = W₁ᵀδ₁. A stepper reveals it one unit at a time;
// central differences of the loss give an independent check for any one
// parameter.

import { B1, B2, FLOWERS, MU, SD, W1, W2 } from "./data";

export const N_IN = 4;
export const N_HID = 4;
export const N_OUT = 3;
export const FEATURES = ["sepal length", "sepal width", "petal length", "petal width"];
export const SHORT = ["sepal L", "sepal W", "petal L", "petal W"];
export const CLASSES = ["setosa", "versicolor", "virginica"];
export { FLOWERS, MU, SD };

export type Vec = number[];
export type Mat = number[][];

/** Everything the loss depends on: the input, the parameters and the target class. */
export interface Params {
  x: Vec;
  W1: Mat;
  b1: Vec;
  W2: Mat;
  b2: Vec;
  y: number;
}

export interface Pass {
  z1: Vec;
  a1: Vec;
  z2: Vec;
  p: Vec;
  L: number;
  /** ∂L/∂z₂ = ŷ − y */
  d2: Vec;
  /** ∂L/∂a₁ = W₂ᵀδ₂ */
  da1: Vec;
  /** ∂L/∂z₁ = ∂L/∂a₁ ⊙ 1[z₁ > 0] */
  d1: Vec;
  gW2: Mat;
  gW1: Mat;
  /** ∂L/∂x = W₁ᵀδ₁ */
  gx: Vec;
}

const copy = (P: Params): Params => ({
  x: P.x.slice(),
  W1: P.W1.map((r) => r.slice()),
  b1: P.b1.slice(),
  W2: P.W2.map((r) => r.slice()),
  b2: P.b2.slice(),
  y: P.y,
});

export const standardize = (cm: Vec): Vec => cm.map((v, i) => (v - MU[i]) / SD[i]);

/** The trained network with flower f's standardized measurements as input. */
export function trained(f: number): Params {
  const fl = FLOWERS[f];
  return copy({ x: standardize(fl.cm), W1, b1: B1, W2, b2: B2, y: fl.species });
}

const affine = (W: Mat, b: Vec, v: Vec): Vec => W.map((row, i) => row.reduce((s, w, j) => s + w * v[j], b[i]));

/** log Σ exp, shifted by the maximum so no exponential overflows. */
function logSumExp(z: Vec): number {
  const m = Math.max(...z);
  return m + Math.log(z.reduce((s, v) => s + Math.exp(v - m), 0));
}

/** The loss alone: two affine maps, a ReLU and a log-softmax. */
export function loss(P: Params): number {
  const z2 = affine(P.W2, P.b2, affine(P.W1, P.b1, P.x).map((v) => Math.max(0, v)));
  return logSumExp(z2) - z2[P.y];
}

export function compute(P: Params): Pass {
  const z1 = affine(P.W1, P.b1, P.x);
  const a1 = z1.map((v) => Math.max(0, v));
  const z2 = affine(P.W2, P.b2, a1);
  const lse = logSumExp(z2);
  const p = z2.map((v) => Math.exp(v - lse));
  const L = lse - z2[P.y];
  const d2 = p.map((v, k) => v - (k === P.y ? 1 : 0));
  const da1 = a1.map((_, j) => d2.reduce((s, d, k) => s + P.W2[k][j] * d, 0));
  const d1 = da1.map((v, j) => (z1[j] > 0 ? v : 0));
  const gW2 = d2.map((d) => a1.map((a) => d * a));
  const gW1 = d1.map((d) => P.x.map((x) => d * x));
  const gx = P.x.map((_, i) => d1.reduce((s, d, j) => s + P.W1[j][i] * d, 0));
  return { z1, a1, z2, p, L, d2, da1, d1, gW2, gW1, gx };
}

// ---------- parameters by id ----------

/** "x:i", "W1:j:i", "b1:j", "W2:k:j" or "b2:k", 0-based. */
export type ParamId = string;

export function paramIds(): ParamId[] {
  const ids: ParamId[] = [];
  for (let i = 0; i < N_IN; i++) ids.push(`x:${i}`);
  for (let j = 0; j < N_HID; j++) {
    for (let i = 0; i < N_IN; i++) ids.push(`W1:${j}:${i}`);
    ids.push(`b1:${j}`);
  }
  for (let k = 0; k < N_OUT; k++) {
    for (let j = 0; j < N_HID; j++) ids.push(`W2:${k}:${j}`);
    ids.push(`b2:${k}`);
  }
  return ids;
}

interface Parsed {
  kind: "x" | "W1" | "b1" | "W2" | "b2";
  a: number;
  b: number;
}

export function parse(id: ParamId): Parsed {
  const [kind, a, b] = id.split(":");
  if (!["x", "W1", "b1", "W2", "b2"].includes(kind)) throw new Error(`bad parameter ${id}`);
  const p = { kind: kind as Parsed["kind"], a: Number(a), b: b === undefined ? -1 : Number(b) };
  const lim = { x: [N_IN, 0], W1: [N_HID, N_IN], b1: [N_HID, 0], W2: [N_OUT, N_HID], b2: [N_OUT, 0] }[p.kind];
  const okA = Number.isInteger(p.a) && p.a >= 0 && p.a < lim[0];
  const okB = lim[1] === 0 ? b === undefined : Number.isInteger(p.b) && p.b >= 0 && p.b < lim[1];
  if (!okA || !okB) throw new Error(`bad parameter ${id}`);
  return p;
}

export function isParam(id: string): boolean {
  try {
    parse(id);
    return true;
  } catch {
    return false;
  }
}

export function getParam(P: Params, id: ParamId): number {
  const { kind, a, b } = parse(id);
  if (kind === "W1" || kind === "W2") return P[kind][a][b];
  return P[kind][a];
}

export function setParam(P: Params, id: ParamId, v: number): Params {
  const { kind, a, b } = parse(id);
  const Q = copy(P);
  if (kind === "W1" || kind === "W2") Q[kind][a][b] = v;
  else Q[kind][a] = v;
  return Q;
}

/** ∂L/∂θ for one parameter, read from the backward pass. */
export function analytic(pass: Pass, id: ParamId): number {
  const { kind, a, b } = parse(id);
  if (kind === "x") return pass.gx[a];
  if (kind === "W1") return pass.gW1[a][b];
  if (kind === "b1") return pass.d1[a];
  if (kind === "W2") return pass.gW2[a][b];
  return pass.d2[a];
}

/** Central difference of the loss in one parameter: two more forward passes. */
export function central(P: Params, id: ParamId, h = 1e-5): number {
  const v = getParam(P, id);
  return (loss(setParam(P, id, v + h)) - loss(setParam(P, id, v - h))) / (2 * h);
}

export function relErr(a: number, n: number): number {
  const d = Math.max(Math.abs(a), Math.abs(n));
  return d === 0 ? 0 : Math.abs(a - n) / d;
}

// ---------- the stepper ----------

export type Step =
  | { kind: "start" }
  | { kind: "hid"; j: number }
  | { kind: "out"; k: number }
  | { kind: "loss" }
  | { kind: "dout"; k: number }
  | { kind: "dhid"; j: number }
  | { kind: "dx" };

export const STEPS: Step[] = [
  { kind: "start" },
  ...Array.from({ length: N_HID }, (_, j) => ({ kind: "hid" as const, j })),
  ...Array.from({ length: N_OUT }, (_, k) => ({ kind: "out" as const, k })),
  { kind: "loss" },
  ...Array.from({ length: N_OUT }, (_, k) => ({ kind: "dout" as const, k })),
  ...Array.from({ length: N_HID }, (_, j) => ({ kind: "dhid" as const, j })),
  { kind: "dx" },
];
export const LAST = STEPS.length - 1;

/** What the stepper has computed after step k. */
export interface Shown {
  k: number;
  step: Step;
  hid: boolean[];
  out: boolean[];
  loss: boolean;
  dout: boolean[];
  dhid: boolean[];
  dx: boolean;
}

export function shownAt(k: number): Shown {
  const kk = Math.max(0, Math.min(LAST, Math.round(k)));
  const done = STEPS.slice(1, kk + 1);
  const has = (kind: Step["kind"], n: number) =>
    Array.from({ length: n }, (_, i) => done.some((s) => s.kind === kind && ("j" in s ? s.j : "k" in s ? s.k : -1) === i));
  return {
    k: kk,
    step: STEPS[kk],
    hid: has("hid", N_HID),
    out: has("out", N_OUT),
    loss: done.some((s) => s.kind === "loss"),
    dout: has("dout", N_OUT),
    dhid: has("dhid", N_HID),
    dx: done.some((s) => s.kind === "dx"),
  };
}

/** The step after which ∂L/∂θ for this parameter is known. */
export function stepFor(id: ParamId): number {
  const { kind, a } = parse(id);
  const target = (s: Step) =>
    kind === "x" ? s.kind === "dx" : kind === "W1" || kind === "b1" ? s.kind === "dhid" && s.j === a : s.kind === "dout" && s.k === a;
  return STEPS.findIndex(target);
}

export const gradKnown = (sh: Shown, id: ParamId): boolean => sh.k >= stepFor(id);
