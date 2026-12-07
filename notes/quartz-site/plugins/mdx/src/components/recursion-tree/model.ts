// The recursion tree of T(n) = a T(n/2) + f(n) with f(m) = m^k, level by
// level, beside counts taken from running a real algorithm with that
// recurrence on an input of size n = 2^L. No DOM here: the build, the browser
// and the tests all run this file.

import { mulberry32 } from "../../shared/random";

export type Algo = "binary-search" | "merge-sort" | "karatsuba" | "four-products" | "strassen" | "none";

export interface Preset {
  key: string;
  label: string;
  a: number;
  k: number;
  algo: Algo;
  /** Name of the operation the run counts. */
  op: string;
  /** Largest log2 n the slider offers. */
  maxLog: number;
  /** What n counts, for the size readout. */
  unit: string;
}

export const PRESETS: Preset[] = [
  { key: "binary-search", label: "Binary search", a: 1, k: 0, algo: "binary-search", op: "comparisons", maxLog: 10, unit: "elements" },
  { key: "merge-sort", label: "Merge sort", a: 2, k: 1, algo: "merge-sort", op: "comparisons", maxLog: 10, unit: "elements" },
  { key: "karatsuba", label: "Karatsuba", a: 3, k: 1, algo: "karatsuba", op: "digit operations", maxLog: 10, unit: "digits" },
  { key: "four-products", label: "Four products", a: 4, k: 1, algo: "four-products", op: "digit operations", maxLog: 8, unit: "digits" },
  { key: "strassen", label: "Strassen", a: 7, k: 2, algo: "strassen", op: "scalar operations", maxLog: 6, unit: "" },
  { key: "quadratic", label: "2T(n/2) + n²", a: 2, k: 2, algo: "none", op: "", maxLog: 10, unit: "" },
];

export const DEFAULT_LOG = 6;

export function presetFor(key: unknown): Preset {
  return PRESETS.find((p) => p.key === key) ?? PRESETS[1];
}

export interface Level {
  depth: number;
  /** Subproblems at this depth: a^depth. */
  nodes: number;
  /** Size of each: n / 2^depth. */
  size: number;
  /** a^depth (n/2^depth)^k, the recurrence's work at this depth with unit constant. */
  work: number;
}

/** The recursion tree of T(n) = a T(n/2) + n^k with T(1) = 1, for n = 2^L. */
export function treeLevels(a: number, k: number, L: number): Level[] {
  const out: Level[] = [];
  for (let i = 0; i <= L; i++) {
    const nodes = a ** i;
    const size = 2 ** (L - i);
    out.push({ depth: i, nodes, size, work: nodes * size ** k });
  }
  return out;
}

export type Case = "leaves" | "balanced" | "root";

/** Master theorem case for b = 2: compare a with 2^k. */
export function masterCase(a: number, k: number): Case {
  const r = a / 2 ** k;
  return r > 1 ? "leaves" : r < 1 ? "root" : "balanced";
}

/** Closed form of the level sum: sum_{i=0}^{L} n^k r^i with r = a/2^k. */
export function closedTotal(a: number, k: number, L: number): number {
  const n = 2 ** L;
  const r = a / 2 ** k;
  return r === 1 ? n ** k * (L + 1) : (n ** k * (r ** (L + 1) - 1)) / (r - 1);
}

// --- runs of real algorithms, counting work by recursion depth --------------

export interface Counts {
  calls: number[];
  ops: number[];
}

function counter(): Counts & { at: (d: number, ops: number) => void; call: (d: number) => void } {
  const calls: number[] = [];
  const ops: number[] = [];
  return {
    calls,
    ops,
    call(d) {
      calls[d] = (calls[d] ?? 0) + 1;
      ops[d] = ops[d] ?? 0;
    },
    at(d, x) {
      ops[d] = (ops[d] ?? 0) + x;
    },
  };
}

/** Recursive binary search for an absent key in 0..n-1; one comparison per call. */
export function binarySearch(n: number, seed: number): Counts & { found: boolean } {
  const c = counter();
  const key = Math.floor(mulberry32(seed)() * n) + 0.5; // between two elements, so never found
  const go = (lo: number, hi: number, d: number): boolean => {
    if (lo >= hi) return false;
    c.call(d);
    const mid = (lo + hi) >> 1;
    c.at(d, 1);
    if (mid === key) return true;
    return mid < key ? go(mid + 1, hi, d + 1) : go(lo, mid, d + 1);
  };
  const found = go(0, n, 0);
  return { calls: c.calls, ops: c.ops, found };
}

/** Top-down merge sort of a random permutation; counts key comparisons in each merge. */
export function mergeSort(n: number, seed: number): Counts & { sorted: number[] } {
  const rand = mulberry32(seed);
  const xs = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
  const c = counter();
  const sort = (v: number[], d: number): number[] => {
    c.call(d);
    if (v.length <= 1) return v;
    const h = v.length >> 1;
    const left = sort(v.slice(0, h), d + 1);
    const right = sort(v.slice(h), d + 1);
    const out: number[] = [];
    let i = 0;
    let j = 0;
    let cmp = 0;
    while (i < left.length && j < right.length) {
      cmp++;
      out.push(left[i] <= right[j] ? left[i++] : right[j++]);
    }
    while (i < left.length) out.push(left[i++]);
    while (j < right.length) out.push(right[j++]);
    c.at(d, cmp);
    return out;
  };
  const sorted = sort(xs, 0);
  return { calls: c.calls, ops: c.ops, sorted };
}

// Integers are little-endian arrays of decimal digits. Every addition,
// subtraction or carry step on one digit counts as one operation, and so does
// each one-digit product at a leaf.

const BASE = 10;

/** Random n-digit operand (leading digit nonzero). */
export function randomDigits(n: number, rand: () => number): number[] {
  const d = Array.from({ length: n }, () => Math.floor(rand() * BASE));
  d[n - 1] = 1 + Math.floor(rand() * (BASE - 1));
  return d;
}

/** Adds signed digits v into res at offset; returns the number of digit additions. */
function addAt(res: number[], v: number[], offset: number): number {
  for (let i = 0; i < v.length; i++) res[offset + i] += v[i];
  return v.length;
}

function normalize(res: number[]): number {
  let carry = 0;
  for (let i = 0; i < res.length; i++) {
    const t = res[i] + carry;
    const q = Math.floor(t / BASE);
    res[i] = t - q * BASE;
    carry = q;
  }
  if (carry !== 0) throw new Error("product overflowed its digits");
  return res.length;
}

/** x + y for equal-length digit arrays: the low digits and the carry out. */
function addCarry(x: number[], y: number[]): { sum: number[]; carry: number } {
  const sum = new Array<number>(x.length);
  let carry = 0;
  for (let i = 0; i < x.length; i++) {
    const t = x[i] + y[i] + carry;
    carry = t >= BASE ? 1 : 0;
    sum[i] = t - carry * BASE;
  }
  return { sum, carry };
}

/**
 * Product of two n-digit numbers (n a power of 2) by recursion down to one
 * digit, with three half-size products (Karatsuba) or four (the direct
 * split). Returns 2n digits.
 */
export function multiply(x: number[], y: number[], three: boolean): { product: number[]; counts: Counts } {
  const c = counter();
  const rec = (a: number[], b: number[], depth: number): number[] => {
    c.call(depth);
    const n = a.length;
    if (n === 1) {
      c.at(depth, 1);
      const p = a[0] * b[0];
      return [p % BASE, Math.floor(p / BASE)];
    }
    const h = n >> 1;
    const a0 = a.slice(0, h);
    const a1 = a.slice(h);
    const b0 = b.slice(0, h);
    const b1 = b.slice(h);
    const res = new Array<number>(2 * n).fill(0);
    let ops = 0;
    if (three) {
      const z0 = rec(a0, b0, depth + 1);
      const z2 = rec(a1, b1, depth + 1);
      const sa = addCarry(a0, a1);
      const sb = addCarry(b0, b1);
      ops += 2 * h;
      const z1 = rec(sa.sum, sb.sum, depth + 1);
      // (a0+a1)(b0+b1) = z1 + ca sb B^h + cb sa B^h + ca cb B^2h; subtract z0 and z2.
      const mid = new Array<number>(2 * h + 1).fill(0);
      for (let i = 0; i < 2 * h; i++) mid[i] = z1[i] - z0[i] - z2[i];
      ops += 4 * h;
      if (sa.carry) ops += addAt(mid, sb.sum, h);
      if (sb.carry) ops += addAt(mid, sa.sum, h);
      if (sa.carry && sb.carry) {
        mid[2 * h] += 1;
        ops += 1;
      }
      ops += addAt(res, z0, 0) + addAt(res, z2, 2 * h) + addAt(res, mid, h);
    } else {
      const z0 = rec(a0, b0, depth + 1);
      const z1 = rec(a0, b1, depth + 1);
      const z2 = rec(a1, b0, depth + 1);
      const z3 = rec(a1, b1, depth + 1);
      ops += addAt(res, z0, 0) + addAt(res, z3, 2 * h) + addAt(res, z1, h) + addAt(res, z2, h);
    }
    ops += normalize(res);
    c.at(depth, ops);
    return res;
  };
  const product = rec(x, y, 0);
  return { product, counts: { calls: c.calls, ops: c.ops } };
}

export type Matrix = number[][];

export function randomMatrix(n: number, rand: () => number): Matrix {
  return Array.from({ length: n }, () => Array.from({ length: n }, () => Math.floor(rand() * 10)));
}

/** Strassen's seven-product recursion down to 1 by 1 blocks; 18 block additions per call. */
export function strassen(A: Matrix, B: Matrix): { product: Matrix; counts: Counts } {
  const c = counter();
  const add = (X: Matrix, Y: Matrix, s: number): Matrix => X.map((row, i) => row.map((v, j) => v + s * Y[i][j]));
  const quad = (X: Matrix, r: number, q: number, h: number): Matrix => X.slice(r * h, r * h + h).map((row) => row.slice(q * h, q * h + h));
  const rec = (X: Matrix, Y: Matrix, d: number): Matrix => {
    c.call(d);
    const n = X.length;
    if (n === 1) {
      c.at(d, 1);
      return [[X[0][0] * Y[0][0]]];
    }
    const h = n >> 1;
    const [a11, a12, a21, a22] = [quad(X, 0, 0, h), quad(X, 0, 1, h), quad(X, 1, 0, h), quad(X, 1, 1, h)];
    const [b11, b12, b21, b22] = [quad(Y, 0, 0, h), quad(Y, 0, 1, h), quad(Y, 1, 0, h), quad(Y, 1, 1, h)];
    const m1 = rec(add(a11, a22, 1), add(b11, b22, 1), d + 1);
    const m2 = rec(add(a21, a22, 1), b11, d + 1);
    const m3 = rec(a11, add(b12, b22, -1), d + 1);
    const m4 = rec(a22, add(b21, b11, -1), d + 1);
    const m5 = rec(add(a11, a12, 1), b22, d + 1);
    const m6 = rec(add(a21, a11, -1), add(b11, b12, 1), d + 1);
    const m7 = rec(add(a12, a22, -1), add(b21, b22, 1), d + 1);
    const c11 = add(add(add(m1, m4, 1), m5, -1), m7, 1);
    const c12 = add(m3, m5, 1);
    const c21 = add(m2, m4, 1);
    const c22 = add(add(add(m1, m2, -1), m3, 1), m6, 1);
    c.at(d, 18 * h * h);
    const out: Matrix = [];
    for (let i = 0; i < h; i++) out.push([...c11[i], ...c12[i]]);
    for (let i = 0; i < h; i++) out.push([...c21[i], ...c22[i]]);
    return out;
  };
  const product = rec(A, B, 0);
  return { product, counts: { calls: c.calls, ops: c.ops } };
}

/** Runs the preset's algorithm on a seeded input of size 2^L; null for a bare recurrence. */
export function measure(p: Preset, L: number, seed = 1): Counts | null {
  const n = 2 ** L;
  const rand = mulberry32(seed);
  switch (p.algo) {
    case "binary-search":
      return binarySearch(n, seed);
    case "merge-sort":
      return mergeSort(n, seed);
    case "karatsuba":
    case "four-products":
      return multiply(randomDigits(n, rand), randomDigits(n, rand), p.algo === "karatsuba").counts;
    case "strassen":
      return strassen(randomMatrix(n, rand), randomMatrix(n, rand)).counts;
    default:
      return null;
  }
}

/** Geometric mean of the ratio between consecutive levels, over levels 0..last. */
export function meanRatio(work: number[], last: number): number {
  if (last < 1 || work[0] <= 0 || work[last] <= 0) return NaN;
  return (work[last] / work[0]) ** (1 / last);
}

/** Index and share of total of the largest entry. */
export function peak(work: number[]): { depth: number; share: number } {
  let depth = 0;
  let total = 0;
  for (let i = 0; i < work.length; i++) {
    total += work[i];
    if (work[i] > work[depth]) depth = i;
  }
  return { depth, share: total > 0 ? work[depth] / total : 0 };
}
