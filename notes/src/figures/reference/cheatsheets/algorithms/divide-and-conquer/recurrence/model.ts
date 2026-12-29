// Solves T(n) = Σ aᵢ T(cᵢ n) + n^k log^j n by one number, the share
// s = Σ aᵢ cᵢ^k: the work one level down over the work here. This is the
// theorem of Akra and Bazzi for work of this form. Calls on n - d and on √n
// have no such share and are solved by a sum and by substitution.

import { read, type Recurrence } from "./parse.ts";

/** base^n · n^k · log^j n · (log log n)^l */
export interface Growth { base: number; k: number; j: number; l: number }

export type Verdict = "top" | "equal" | "leaves" | "slow" | "root";

export interface Answer {
  growth: Growth;
  verdict: Verdict;
  /** Σ aᵢ cᵢ^k, for calls on a share of n. */
  share?: number;
  /** The answer is only an upper bound: O, not Θ. */
  upper: boolean;
  r: Recurrence;
}

const EPS = 1e-9;
const plain = (k: number, j = 0, l = 0): Growth => ({ base: 1, k, j, l });

/** The x at which a decreasing function reaches 1. */
function crossing(f: (x: number) => number, lo: number, hi: number): number {
  while (f(hi) > 1) hi *= 2;
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (f(m) > 1) lo = m;
    else hi = m;
  }
  const near = Math.round(hi);
  return Math.abs(hi - near) < 1e-10 ? near : hi;
}

/** Calls on shares cᵢ, work n^k log^j n. */
function byShare(terms: { a: number; c: number }[], k: number, j: number): { growth: Growth; share: number; verdict: Verdict; settled: boolean } {
  const at = (p: number) => terms.reduce((s, t) => s + t.a * t.c ** p, 0);
  const share = at(k);
  if (share < 1 - EPS) return { growth: plain(k, j), share, verdict: "top", settled: false };
  if (share > 1 + EPS) return { growth: plain(crossing(at, k, k + 1)), share, verdict: "leaves", settled: true };
  const growth = j > -1 + EPS ? plain(k, j + 1) : j > -1 - EPS ? plain(k, 0, 1) : plain(k);
  return { growth, share: 1, verdict: "equal", settled: j < -1 - EPS };
}

/** Work that is only an O leaves the answer an O, unless T is this large with no work at all. */
export function solve(source: string): Answer {
  const { settled, ...a } = answer(source);
  return { ...a, upper: a.r.upper === "all" || (a.r.upper === "work" && !settled) };
}

/** `settled`: the leaves alone cost as much as the answer. */
function answer(source: string): Omit<Answer, "upper"> & { settled: boolean } {
  const r = read(source);
  const kinds = new Set(r.calls.map((c) => c.call.kind));
  if (kinds.size > 1) throw new Error("mix");
  if (kinds.has("share")) {
    const terms = r.calls.map(({ a, call }) => ({ a, c: call.kind === "share" ? call.c : 0 }));
    return { ...byShare(terms, r.k, r.j), r };
  }
  const a = r.calls.reduce((s, c) => s + c.a, 0);
  if (kinds.has("root")) {
    if (r.k > 0) return { growth: plain(r.k, r.j), verdict: "root", settled: false, r };
    // With m = log n this is S(m) = a S(m/2) + m^j.
    const { growth, settled } = byShare([{ a, c: 0.5 }], r.j, 0);
    return { growth: plain(0, growth.k, growth.j), verdict: "root", settled, r };
  }
  if (Math.abs(a - 1) < EPS) return { growth: plain(r.k + 1, r.j), verdict: "slow", settled: false, r };
  if (a < 1) return { growth: plain(r.k, r.j), verdict: "slow", settled: false, r };
  const less = (x: number) => r.calls.reduce((s, { a, call }) => s + a * x ** -(call.kind === "less" ? call.d : 1), 0);
  return { growth: { base: crossing(less, 1, 2), k: 0, j: 0, l: 0 }, verdict: "slow", settled: true, r };
}

/** The recurrences on the page, by what decides them. */
export const ROWS: Record<"top" | "equal" | "leaves" | "slow", [recurrence: string, seen: string][]> = {
  top: [
    ["T(n/2) + n", "quickselect, when the pivot lands in the middle"],
    ["T(n/5) + T(7n/10) + n", "kth smallest, by medians of 5"],
  ],
  equal: [
    ["T(n/2) + 1", "binary search"],
    ["2T(n/2) + n", "merge sort"],
    ["2T(n/2) + n log n", "closest pair, sorting at every level"],
  ],
  leaves: [
    ["2T(n/2) + 1", "largest element, walking a balanced tree"],
    ["3T(n/2) + n", "Karatsuba’s multiplication"],
    ["4T(n/2) + n", "multiplication by four half products"],
    ["7T(n/2) + n²", "Strassen’s matrix product"],
  ],
  slow: [
    ["T(n-1) + n", "quicksort, when the pivot is always the smallest"],
    ["2T(n-1) + 1", "Towers of Hanoi"],
    ["T(n-1) + T(n-2) + 1", "naive Fibonacci"],
    ["T(√n) + 1", "van Emde Boas tree over n possible keys"],
  ],
};
export const OPENING = "T(n/5) + T(7n/10) + n";
