// n independent draws, and how much of their spread is due to the one furthest
// out, the next nine, and all the others. Seeded, so the page always opens alike.

export const COUNTS = [100, 1000, 10000] as const;
export const START = 1000;
export const DRAWS = 4;

export interface Law {
  key: string;
  name: string;
  /** One draw from a number u in (0, 1]. */
  draw: (u: number) => number;
}

/** Pr[X > x] = x^-a for x above 1. */
const pareto = (a: number) => (u: number): number => u ** (-1 / a);

export const LAWS: Law[] = [
  { key: "exponential", name: "Exponential", draw: (u) => -Math.log(u) },
  { key: "pareto-1.5", name: "Pareto, exponent 1.5", draw: pareto(1.5) },
  { key: "pareto-0.69", name: "Pareto, exponent 0.69", draw: pareto(0.69) },
];

/** mulberry32: small, seeded, good enough for a picture. Never returns 0. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) + 1) / 4294967296;
  };
}

/** Shares of the sum of squared distances from the average: the largest square, and the nine after it. */
export function shares(law: Law, n: number, next: () => number): [number, number] {
  const draws = Float64Array.from({ length: n }, () => law.draw(next()));
  const mean = draws.reduce((a, b) => a + b, 0) / n;
  const squares = draws.map((x) => (x - mean) ** 2).sort();
  const sum = squares.reduce((a, b) => a + b, 0);
  let nine = 0;
  for (let i = 2; i <= 10; i++) nine += squares[n - i];
  return [squares[n - 1] / sum, nine / sum];
}

/** For each law, the shares in a few sums of n draws. */
export function draws(seed: number, n: number): [number, number][][] {
  const next = random(seed);
  return LAWS.map((law) => Array.from({ length: DRAWS }, () => shares(law, n, next)));
}
