// A two-unit ReLU hidden layer on the four XOR inputs, free of the DOM. Each
// hidden unit is a line w . x + b = 0 in the input plane; ReLU sends the
// half-plane w . x + b < 0 to zero. The four inputs land at h = ReLU(Wx + b)
// in hidden space, and a linear program decides whether some output line
// v . h + c = 0 separates the classes there.

import { feasible } from "./lp";

export interface Unit {
  w: [number, number];
  b: number;
}

export const INPUTS: Array<[number, number]> = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
];
export const XOR = [0, 1, 1, 0];

/** Goodfellow et al.'s solution, as given in SLP3 and the note. */
export const GOODFELLOW: [Unit, Unit] = [
  { w: [1, 1], b: 0 },
  { w: [1, 1], b: -1 },
];

export const relu = (z: number): number => (z > 0 ? z : 0);
export const pre = (u: Unit, x: [number, number]): number => u.w[0] * x[0] + u.w[1] * x[1] + u.b;
export const hidden = (units: [Unit, Unit], x: [number, number]): [number, number] => [
  relu(pre(units[0], x)),
  relu(pre(units[1], x)),
];

export const EPS = 1e-9;

export type Reason =
  | { kind: "collide"; i: number; j: number }
  | { kind: "cross" };

export interface Separation {
  ok: boolean;
  /** Output weights and bias with (2t - 1)(v . h + c) >= 1 for every input, when ok. */
  v: [number, number];
  c: number;
  reason: Reason | null;
}

/**
 * Finds an output line separating the classes in hidden space by linear
 * programming: (2t_i - 1)(v . h_i + c) >= 1 for every input, minimizing
 * |v_1| + |v_2| so the line sits well between the classes. When none exists,
 * the reason is two inputs of opposite class mapped to one point, or else the
 * segment between one class's points crossing the other's (for two points
 * per class, the only ways strict separation fails).
 */
export function separate(H: Array<[number, number]>, t: number[] = XOR): Separation {
  const G = H.map((h, i) => {
    const s = 2 * t[i] - 1;
    return [s * h[0], s * h[1], s];
  });
  const res = feasible(G, H.map(() => 1), 2);
  if (res.ok) return { ok: true, v: [res.z[0], res.z[1]], c: res.z[2], reason: null };
  for (let i = 0; i < H.length; i++)
    for (let j = i + 1; j < H.length; j++)
      if (t[i] !== t[j] && Math.abs(H[i][0] - H[j][0]) < 1e-7 && Math.abs(H[i][1] - H[j][1]) < 1e-7)
        return { ok: false, v: [0, 0], c: 0, reason: { kind: "collide", i, j } };
  return { ok: false, v: [0, 0], c: 0, reason: { kind: "cross" } };
}

export function analyze(units: [Unit, Unit]) {
  const H = INPUTS.map((x) => hidden(units, x));
  return { H, sep: separate(H) };
}

/**
 * A random placement: each line has a direction drawn uniformly from the
 * circle and passes through a point drawn uniformly from the unit square,
 * with |w| = 1.
 */
export function randomUnit(rand: () => number): Unit {
  const th = 2 * Math.PI * rand();
  const w: [number, number] = [Math.cos(th), Math.sin(th)];
  const p = [rand(), rand()];
  return { w, b: -(w[0] * p[0] + w[1] * p[1]) };
}

/** The share of random placements of both lines that make the classes separable. */
export function separableShare(rand: () => number, n: number): number {
  let ok = 0;
  for (let k = 0; k < n; k++) {
    const units: [Unit, Unit] = [randomUnit(rand), randomUnit(rand)];
    if (analyze(units).sep.ok) ok++;
  }
  return ok / n;
}
