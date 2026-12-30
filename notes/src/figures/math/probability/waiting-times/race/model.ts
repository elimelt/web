// Three clocks race: whichever rings first wins. Clocks ring at a rate per
// minute and have no memory. The third can be made to age instead: a Weibull
// wait of shape 4 with the same mean, which rarely ends early.

export const NAMES = ["A", "B", "C"] as const;
export const RATES = { min: 1, max: 5 };
export const RACES = 160;
const SHAPE = 4;
/** Gamma(1 + 1/4), so that scale = mean / GAMMA. */
const GAMMA = 0.9064024770554771;

export interface Setup {
  /** Rings a minute. */
  rates: [number, number, number];
  ages: boolean;
}
export const START: Setup = { rates: [1, 2, 3], ages: false };

// ---- 160 races drawn with fixed random numbers

/** mulberry32: a small seeded generator, the same races for everyone. */
function uniform(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** One wait per clock and race at rate 1: minus the log of a uniform number. */
const waits: number[][] = (() => {
  const u = uniform(12);
  return Array.from({ length: RACES }, () => NAMES.map(() => -Math.log(1 - u())));
})();

export interface Result {
  /** Minutes until the first ring. */
  time: number;
  winner: number;
}

/** The races, shortest first. */
export function races({ rates, ages }: Setup): Result[] {
  return waits
    .map((unit) => {
      const rings = unit.map((w, i) => (ages && i === 2 ? w ** (1 / SHAPE) / (rates[i] * GAMMA) : w / rates[i]));
      const time = Math.min(...rings);
      return { time, winner: rings.indexOf(time) };
    })
    .sort((p, q) => p.time - q.time);
}

// ---- the same, exactly

export interface Exact {
  /** Share of all races that each clock wins. */
  wins: number[];
  /** Mean length in minutes of the races it wins. */
  length: number[];
  /** Who wins the shortest fifth of all races, the next, ... the longest. */
  fifths: number[][];
}

export function exact({ rates, ages }: Setup): Exact {
  const total = rates[0] + rates[1] + rates[2];
  if (!ages) {
    const wins = rates.map((r) => r / total);
    return { wins, length: rates.map(() => 1 / total), fifths: Array.from({ length: 5 }, () => wins) };
  }
  // Step through time. Between two steps the races that end are shared out by
  // the rates in the middle of the step.
  const scale = 1 / (rates[2] * GAMMA);
  const others = rates[0] + rates[1];
  const left = (t: number) => Math.exp(-others * t - (t / scale) ** SHAPE);
  const steps = 6000;
  const end = Math.min(25 / others, 3 * scale);
  const wins = [0, 0, 0];
  const length = [0, 0, 0];
  const fifths = Array.from({ length: 5 }, () => [0, 0, 0]);
  for (let k = 0; k < steps; k++) {
    const t = ((k + 0.5) * end) / steps;
    const from = left((k * end) / steps);
    const ending = from - left(((k + 1) * end) / steps);
    const c = (SHAPE * t ** (SHAPE - 1)) / scale ** SHAPE;
    const fifth = Math.min(4, Math.floor((1 - from + ending / 2) * 5));
    [rates[0], rates[1], c].forEach((rate, i) => {
      const part = (ending * rate) / (others + c);
      wins[i] += part;
      length[i] += part * t;
      fifths[fifth][i] += part;
    });
  }
  return {
    wins,
    length: length.map((l, i) => l / wins[i]),
    fifths: fifths.map((f) => f.map((v) => v / (f[0] + f[1] + f[2]))),
  };
}
