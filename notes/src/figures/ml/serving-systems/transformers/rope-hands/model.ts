// Rotary position encoding for one head of Llama 3 8B: 128 numbers, base
// 500,000. Number j and number j + 64 form a pair, a hand on a clock, and the
// hand turns by theta_j for every position. The query and the key here are the
// same vector with 64 hands of equal length, so that any angle between them
// comes from the distance alone.

export const HEAD = 128;
export const HALF = HEAD / 2;
export const BASE = 500000;
export const LAST = 511;

/** Radians a token, for pair j. */
export const theta = (j: number): number => BASE ** (-j / HALF);
/** Tokens for a full turn of pair j. */
export const period = (j: number): number => (2 * Math.PI) / theta(j);

/** The pairs that are drawn: the fastest, two between, the slowest. */
export const SHOWN = [0, 16, 32, 63];

/** x turned to position p, as Hugging Face's Llama code does it. */
export function turn(x: number[], p: number): number[] {
  const out = new Array<number>(x.length);
  for (let j = 0; j < HALF; j++) {
    const c = Math.cos(p * theta(j));
    const s = Math.sin(p * theta(j));
    out[j] = x[j] * c - x[j + HALF] * s;
    out[j + HALF] = x[j] * s + x[j + HALF] * c;
  }
  return out;
}

/** The score of equal vectors at a distance, as a share of its value at distance 0. */
export function match(distance: number): number {
  let sum = 0;
  for (let j = 0; j < HALF; j++) sum += Math.cos(distance * theta(j));
  return sum / HALF;
}

export interface State {
  key: number;
  query: number;
}
export const OPENING: State = { key: 100, query: 140 };

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(x)));

/** A query only ever looks at keys at or before its own position. */
export const moveKey = (s: State, to: number): State => ({ ...s, key: clamp(to, 0, s.query) });
export const moveQuery = (s: State, to: number): State => ({ ...s, query: clamp(to, s.key, LAST) });
export const moveBoth = (s: State, by: number): State => {
  const d = clamp(by, -s.key, LAST - s.query);
  return { key: s.key + d, query: s.query + d };
};
