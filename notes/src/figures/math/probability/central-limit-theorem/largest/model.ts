// 1,000 independent parts laid end to end: how much of the sum is the largest
// one, the next nine, and all the others. Seeded, so the page always opens alike.

export const PARTS = 1000;
export const DRAWS = 4;

export interface Law {
  key: string;
  name: string;
  /** One part from a number u in (0, 1]. */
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

/** Shares of the sum: the largest part, and the nine after it. */
export function shares(law: Law, next: () => number): [number, number] {
  const parts = Float64Array.from({ length: PARTS }, () => law.draw(next())).sort();
  const sum = parts.reduce((a, b) => a + b, 0);
  let nine = 0;
  for (let i = 2; i <= 10; i++) nine += parts[PARTS - i];
  return [parts[PARTS - 1] / sum, nine / sum];
}

/** For each law, the shares in a few sums. */
export function draws(seed: number): [number, number][][] {
  const next = random(seed);
  return LAWS.map((law) => Array.from({ length: DRAWS }, () => shares(law, next)));
}
