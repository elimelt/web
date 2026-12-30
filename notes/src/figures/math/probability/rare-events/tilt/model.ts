// Failures among 1,000 independent requests, simulated at one rate and weighted back to 5%.
// An estimate is the average, over 10,000 runs, of the weight of each run with 100 failures or more.
// Weights depend only on the number of failures, so a run is one draw from a binomial distribution.

export const REQUESTS = 1000;
export const TRUE_RATE = 0.05;
export const LEVEL = 100;
export const RUNS = 10_000;
export const ESTIMATES = 40;
/** Simulated rates on offer, in percent. */
export const RATES = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

const logChoose: number[] = [0];
for (let k = 1; k <= REQUESTS; k++) logChoose.push(logChoose[k - 1] + Math.log((REQUESTS - k + 1) / k));

/** Chance of each number of failures at a failure rate. */
export const chances = (rate: number): number[] => logChoose.map((c, k) => Math.exp(c + k * Math.log(rate) + (REQUESTS - k) * Math.log1p(-rate)));

const atTrueRate = chances(TRUE_RATE);
export const EXACT = atTrueRate.slice(LEVEL).reduceRight((a, b) => a + b, 0);
/** How the exact value is made up: the chance of each count, given an alarm. */
export const answer = atTrueRate.map((c, k) => (k < LEVEL ? 0 : c / EXACT));

/** How much likelier a run with this many failures is at the true rate than at the simulated one. */
export const weight = (failures: number, rate: number): number =>
  Math.exp(failures * Math.log(TRUE_RATE / rate) + (REQUESTS - failures) * Math.log((1 - TRUE_RATE) / (1 - rate)));

/** Expected number of runs out of 10,000 with 100 to 105 failures. */
export const useful = (rate: number): number => RUNS * chances(rate).slice(LEVEL, 106).reduce((a, b) => a + b, 0);

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draws counts by walking up the distribution from a remembered place near the answer. */
export function sampler(rate: number, next: () => number): () => number {
  const upTo: number[] = [];
  let sum = 0;
  for (const c of chances(rate)) upTo.push((sum += c));
  const start = new Uint16Array(4096);
  for (let i = 0, k = 0; i < start.length; i++) {
    while (k < REQUESTS && upTo[k] < i / start.length) k++;
    start[i] = k;
  }
  return () => {
    const u = next();
    let k = start[(u * start.length) | 0];
    while (k < REQUESTS && upTo[k] < u) k++;
    return k;
  };
}

export interface Estimate {
  value: number;
  /** The standard error that the runs themselves give. */
  error: number;
  /** Whether the true value lies within two of those of the estimate. */
  holds: boolean;
  /** How much of the total comes from the run with the largest weight. 0 if no run set off the alarm. */
  share: number;
}

export const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length % 2 ? sorted[sorted.length >> 1] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
};

export function estimates(percent: number, round: number): Estimate[] {
  const rate = percent / 100;
  const draw = sampler(rate, random(round * 1009 + percent * 7919));
  const weights = answer.map((_, k) => (k < LEVEL ? 0 : weight(k, rate)));
  return Array.from({ length: ESTIMATES }, () => {
    let sum = 0;
    let squares = 0;
    let largest = 0;
    for (let i = 0; i < RUNS; i++) {
      const w = weights[draw()];
      sum += w;
      squares += w * w;
      if (w > largest) largest = w;
    }
    const value = sum / RUNS;
    const error = Math.sqrt(Math.max(0, squares / RUNS - value * value) / RUNS);
    return { value, error, holds: Math.abs(value - EXACT) <= 2 * error, share: sum > 0 ? largest / sum : 0 };
  });
}
