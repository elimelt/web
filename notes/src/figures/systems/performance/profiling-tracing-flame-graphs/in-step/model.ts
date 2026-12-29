// A program that spends the first 2 ms of every 10 in phase_a, and a sampler
// with a fixed period. Where in the cycle does each of its ticks land?
// Whole numbers only: a tick on the edge of phase_a must not depend on rounding.

export const CYCLE = 10;
export const PHASE_A = 2;
export const MIN_RATE = 40;
export const MAX_RATE = 250;

export interface Tick {
  /** Which cycle of the program it fell in, and where in that cycle, in ms. */
  cycle: number;
  at: number;
  inA: boolean;
}

/** Ticks of the first `seconds`, at `rate` a second, armed `start` ms into a cycle. */
export function ticks(rate: number, start: number, seconds = 1): Tick[] {
  const out: Tick[] = [];
  const turn = 100 * rate; // one cycle, in units of 1/(10 * rate) ms
  const first = Math.round(10 * start) * rate;
  for (let k = 1; ; k++) {
    const t = first + 10_000 * k;
    if (t >= 100 * seconds * turn) return out;
    const at = t % turn;
    out.push({ cycle: Math.floor(t / turn), at: at / (10 * rate), inA: at < (PHASE_A * turn) / CYCLE });
  }
}

/** How many different points of the cycle the sampler ever looks at. */
export function places(rate: number): number {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  // Periods 1000/rate and 10 ms: the ticks repeat after rate / gcd(rate, 100) of them.
  return rate / gcd(rate, 100);
}
