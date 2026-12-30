// The small drawing beside each entry: the chances or the density at one setting, with the mean and the standard deviation.

const lnGamma = (z: number): number => {
  // Stirling's series, after moving z up to where it is accurate.
  let shift = 0;
  while (z < 12) shift -= Math.log(z++);
  return shift + (z - 0.5) * Math.log(z) - z + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * z) - 1 / (360 * z ** 3) + 1 / (1260 * z ** 5);
};
const choose = (n: number, k: number): number => (k < 0 || k > n ? 0 : Math.round(Math.exp(lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1))));

export interface Shape {
  /** Whole numbers get columns, the rest a curve. */
  steps?: boolean;
  /** The setting drawn, as shown under the drawing. */
  at: string;
  f: (x: number) => number;
  /** First and last value drawn. */
  from: number;
  to: number;
  ticks: number[];
  mean?: number;
  sd?: number;
  /** The standard normal behind it. */
  normal?: boolean;
}

const normal = (x: number, mu = 0, s = 1) => Math.exp(-(((x - mu) / s) ** 2) / 2) / (s * Math.sqrt(2 * Math.PI));
const gamma = (x: number, k: number, rate: number) => (x <= 0 ? 0 : Math.exp(k * Math.log(rate) + (k - 1) * Math.log(x) - lnGamma(k) - rate * x));
const i = (s: string) => `<i>${s}</i>`;

export const SHAPES: Record<string, Shape> = {
  bernoulli: { steps: true, at: `${i("p")} = 0.3`, f: (k) => [0.7, 0.3][k] ?? 0, from: 0, to: 1, ticks: [0, 1], mean: 0.3, sd: Math.sqrt(0.21) },
  binomial: { steps: true, at: `${i("n")} = 12, ${i("p")} = 0.3`, f: (k) => choose(12, k) * 0.3 ** k * 0.7 ** (12 - k), from: 0, to: 12, ticks: [0, 6, 12], mean: 3.6, sd: Math.sqrt(2.52) },
  hypergeometric: { steps: true, at: `${i("N")} = 20, ${i("K")} = 6, ${i("n")} = 12`, f: (k) => (choose(6, k) * choose(14, 12 - k)) / choose(20, 12), from: 0, to: 12, ticks: [0, 6, 12], mean: 3.6, sd: Math.sqrt((2.52 * 8) / 19) },
  categorical: { steps: true, at: `${i("p")} = 0.5, 0.3, 0.15, 0.05`, f: (k) => [0.5, 0.3, 0.15, 0.05][k] ?? 0, from: 0, to: 3, ticks: [0, 1, 2, 3] },
  whole: { steps: true, at: `${i("a")} = 1, ${i("b")} = 6`, f: (k) => (k >= 1 && k <= 6 ? 1 / 6 : 0), from: 0, to: 7, ticks: [1, 6], mean: 3.5, sd: Math.sqrt(35 / 12) },
  geometric: { steps: true, at: `${i("p")} = 0.25`, f: (k) => (k < 1 ? 0 : 0.75 ** (k - 1) * 0.25), from: 0, to: 14, ticks: [1, 7, 14], mean: 4, sd: Math.sqrt(12) },
  "negative-binomial": { steps: true, at: `${i("r")} = 3, ${i("p")} = 0.5`, f: (k) => choose(k - 1, 2) * 0.5 ** k, from: 0, to: 14, ticks: [3, 7, 14], mean: 6, sd: Math.sqrt(6) },
  exponential: { at: `λ = 1`, f: (x) => (x < 0 ? 0 : Math.exp(-x)), from: 0, to: 6, ticks: [0, 3, 6], mean: 1, sd: 1 },
  gamma: { at: `${i("k")} = 3, λ = 1`, f: (x) => gamma(x, 3, 1), from: 0, to: 10, ticks: [0, 5, 10], mean: 3, sd: Math.sqrt(3) },
  poisson: { steps: true, at: `μ = 3.6`, f: (k) => Math.exp(k * Math.log(3.6) - 3.6 - lnGamma(k + 1)), from: 0, to: 12, ticks: [0, 6, 12], mean: 3.6, sd: Math.sqrt(3.6) },
  uniform: { at: `${i("a")} = 2, ${i("b")} = 5`, f: (x) => (x >= 2 && x <= 5 ? 1 / 3 : 0), from: 1, to: 6, ticks: [2, 5], mean: 3.5, sd: Math.sqrt(0.75) },
  normal: { at: `μ = 0, σ = 1`, f: (x) => normal(x), from: -4, to: 4, ticks: [-3, 0, 3], mean: 0, sd: 1 },
  laplace: { at: `μ = 0, ${i("b")} = 1`, f: (x) => Math.exp(-Math.abs(x)) / 2, from: -5, to: 5, ticks: [-4, 0, 4], mean: 0, sd: Math.SQRT2 },
  "chi-square": { at: `${i("v")} = 4`, f: (x) => gamma(x, 2, 0.5), from: 0, to: 16, ticks: [0, 8, 16], mean: 4, sd: Math.sqrt(8) },
  "student-t": { at: `${i("v")} = 3`, f: (x) => (2 / (Math.PI * Math.sqrt(3))) * (1 + (x * x) / 3) ** -2, from: -5, to: 5, ticks: [-4, 0, 4], mean: 0, sd: Math.sqrt(3), normal: true },
  beta: { at: `${i("a")} = 3, ${i("b")} = 6`, f: (x) => (x < 0 || x > 1 ? 0 : 168 * x * x * (1 - x) ** 5), from: 0, to: 1, ticks: [0, 0.5, 1], mean: 1 / 3, sd: Math.sqrt(18 / 810) },
  lognormal: { at: `μ = 0, σ = 0.8`, f: (x) => (x <= 0 ? 0 : normal(Math.log(x), 0, 0.8) / x), from: 0, to: 6, ticks: [0, 3, 6], mean: Math.exp(0.32), sd: Math.sqrt((Math.exp(0.64) - 1) * Math.exp(0.64)) },
  pareto: { at: `${i("m")} = 1, α = 2.5`, f: (x) => (x < 1 ? 0 : 2.5 / x ** 3.5), from: 0, to: 6, ticks: [1, 3, 6], mean: 5 / 3, sd: Math.sqrt(2.5 / (1.5 ** 2 * 0.5)) },
  cauchy: { at: `${i("x")}<sub>0</sub> = 0, ${i("s")} = 1`, f: (x) => 1 / (Math.PI * (1 + x * x)), from: -5, to: 5, ticks: [-4, 0, 4], normal: true },
};

export const standardNormal = (x: number): number => normal(x);
