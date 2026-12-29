// Where a run's GPU-hours go: the arithmetic at data-sheet speed, what is lost
// inside training steps, and what is lost around them.

/** Dense BF16 speed on the H100 data sheet, FLOP/s. */
export const PEAK = 989e12;

export interface Bill {
  /** Millions of GPU-hours. */
  arithmetic: number;
  inside: number;
  around: number;
}

export interface Run {
  /** Billions of parameters. */
  params: number;
  /** Trillions of tokens. */
  tokens: number;
  gpus: number;
  /** Per cent. */
  mfu: number;
  goodput: number;
}

export interface Estimate extends Bill {
  hours: number;
  days: number;
  /** Tokens a second while it trains. */
  rate: number;
}

/** Published numbers for Llama 3.1 405B; the script is run_account.py. */
export function llama(): Bill {
  const total = 30.84;
  const arithmetic = 3.8e25 / PEAK / 3.6e9;
  const inSteps = 3.8e25 / 400e12 / 3.6e9;
  return { arithmetic, inside: inSteps - arithmetic, around: total - inSteps };
}

export const FIELDS: { key: keyof Run; min: number; max: number }[] = [
  { key: "params", min: 0.001, max: 100_000 },
  { key: "tokens", min: 0.001, max: 10_000 },
  { key: "gpus", min: 1, max: 10_000_000 },
  { key: "mfu", min: 1, max: 100 },
  { key: "goodput", min: 1, max: 100 },
];

export const EXAMPLE: Run = { params: 13, tokens: 2, gpus: 64, mfu: 25, goodput: 90 };
export const LLAMA: Run = { params: 405, tokens: 15.6, gpus: 16384, mfu: 40, goodput: 86 };

export const valid = (r: Run): boolean => FIELDS.every(({ key, min, max }) => Number.isFinite(r[key]) && r[key] >= min && r[key] <= max);

/** Six FLOPs a parameter a token, which leaves out attention. */
export function estimate(r: Run): Estimate {
  const perToken = 6 * r.params * 1e9;
  const arithmetic = (perToken * r.tokens * 1e12) / PEAK / 3.6e9;
  const inSteps = arithmetic / (r.mfu / 100);
  const hours = inSteps / (r.goodput / 100);
  return {
    arithmetic,
    inside: inSteps - arithmetic,
    around: hours - inSteps,
    hours,
    days: (hours * 1e6) / r.gpus / 24,
    rate: (r.gpus * PEAK * (r.mfu / 100)) / perToken,
  };
}
