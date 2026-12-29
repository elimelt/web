// How many items an algorithm gets through in a second, on a computer of
// 10^9 steps a second and on one that is 10^k times as fast.

export interface Cost {
  name: string;
  html: string;
  steps: (n: number) => number;
}

const factorial = (n: number): number => (n < 2 ? 1 : n * factorial(n - 1));

export const COSTS: Cost[] = [
  { name: "n log2 n", html: "<i>n</i> log<sub>2</sub> <i>n</i>", steps: (n) => n * Math.log2(n) },
  { name: "n^2", html: "<i>n</i><sup>2</sup>", steps: (n) => n ** 2 },
  { name: "n^3", html: "<i>n</i><sup>3</sup>", steps: (n) => n ** 3 },
  { name: "2^n", html: "2<sup><i>n</i></sup>", steps: (n) => 2 ** n },
  { name: "n!", html: "<i>n</i>!", steps: factorial },
];

export const BASE = 1e9;
/** The slider goes from 10^0 to 10^MOST times as fast, and opens on 10^START. */
export const MOST = 9;
export const START = 3;

/** The largest n whose steps fit in the budget. */
export function largest(steps: (n: number) => number, budget: number): number {
  let lo = 1;
  let hi = 2;
  while (steps(hi) <= budget) [lo, hi] = [hi, hi * 2];
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    // Past 2^53 there may be no number left between the two.
    if (mid === lo || mid === hi) break;
    if (steps(mid) <= budget) lo = mid;
    else hi = mid;
  }
  return lo;
}

export const reach = (cost: Cost, k: number): number => largest(cost.steps, BASE * 10 ** k);

/** The axis is logarithmic, from 10 items to 10^17. */
export const place = (n: number): number => ((Math.log10(n) - 1) / 16) * 100;

const WORDS: [number, string][] = [[1e15, "quadrillion"], [1e12, "trillion"], [1e9, "billion"], [1e6, "million"]];

/** 31,622 in full, 39.6 million rounded. */
export function items(n: number): string {
  const word = WORDS.find(([size]) => n >= size);
  return word ? `${Number((n / word[0]).toPrecision(3))} ${word[1]}` : n.toLocaleString("en-US");
}
