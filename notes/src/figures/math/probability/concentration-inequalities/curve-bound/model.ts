// X is the number of failures among 1,000 independent requests that each fail
// with probability 0.05. Any curve f that is at least 1 from 100 up, and never
// negative, gives P(X >= 100) <= E[f(X)]. Averages are taken in logarithms,
// because the terms run over hundreds of decades.

export const N = 1000;
export const P = 0.05;
export const ALERT = 100;
/** The last count drawn. Sums always run to N. */
export const LAST = 240;

export type Family = "line" | "parabola" | "exponential";

export interface Curve {
  family: Family;
  /** line: slope in hundredths; parabola: where its lowest point is; exponential: s. */
  value: number;
}

/** What the slider may reach. A steeper line would be negative at 0, so no bound. */
export const RANGE: Record<Family, { min: number; max: number; step: number; start: number }> = {
  line: { min: 0, max: 1, step: 0.01, start: 1 },
  parabola: { min: 0, max: 95, step: 1, start: 50 },
  exponential: { min: 0, max: 1.5, step: 0.01, start: 0.75 },
};

const logP: number[] = [];
{
  const logFact = [0];
  for (let k = 1; k <= N; k++) logFact.push(logFact[k - 1] + Math.log(k));
  for (let k = 0; k <= N; k++) logP.push(logFact[N] - logFact[k] - logFact[N - k] + k * Math.log(P) + (N - k) * Math.log1p(-P));
}

export const chance = (x: number): number => Math.exp(logP[x]);

export function logF({ family, value }: Curve, x: number): number {
  if (family === "line") return Math.log(Math.max(0, 1 + (value / 100) * (x - ALERT)));
  if (family === "parabola") return 2 * Math.log(Math.abs((x - value) / (ALERT - value)));
  return value * (x - ALERT);
}

export interface Average {
  /** E[f(X)], which is the bound. */
  bound: number;
  /** For each count, its share of that average. */
  share: number[];
  /** The mean of the counts, weighted by those shares. */
  mean: number;
}

export function average(curve: Curve): Average {
  const logs = logP.map((p, x) => p + logF(curve, x));
  const top = Math.max(...logs);
  const terms = logs.map((l) => Math.exp(l - top));
  const sum = terms.reduce((a, b) => a + b, 0);
  const share = terms.map((t) => t / sum);
  return { bound: sum * Math.exp(top), share, mean: share.reduce((m, s, x) => m + s * x, 0) };
}

export const EXACT = ((): number => {
  let sum = 0;
  for (let x = N; x >= ALERT; x--) sum += chance(x);
  return sum;
})();
