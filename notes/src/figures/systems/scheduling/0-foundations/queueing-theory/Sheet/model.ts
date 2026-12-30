// The formulas of the note's table for one set of numbers. Times are in ms,
// the arrival rate in jobs per second.

export interface Input { rate: number; size: number; servers: number; cv2: number; ca2: number }
export const START: Input = { rate: 90, size: 10, servers: 1, cv2: 1, ca2: 1 };

/** Chance that every server is busy (Erlang C), from the weights of 0, 1, 2, ... jobs present. */
export function waits(a: number, c: number): number {
  let weight = 1, below = 1;
  for (let n = 1; n < c; n++) {
    weight *= a / n;
    below += weight;
    // Only ratios matter: scale down before the numbers get too large.
    if (below > 1e200) {
      weight /= 1e200;
      below /= 1e200;
    }
  }
  const full = (weight * a) / c / (1 - a / c);
  return full / (below + full);
}

export type Key = "load" | "mm1" | "present" | "p99" | "md1" | "mg1" | "erlang" | "mmc" | "tail" | "gg1";
export type Answers = Record<Key, number>;

/** Infinity where the line grows without end. */
export function answers({ rate, size, servers, cv2, ca2 }: Input): Answers {
  const a = (rate * size) / 1000;
  const one = a < 1 ? 1 / (1 - a) : Infinity;
  const load = a / servers;
  const c = load < 1 ? waits(a, servers) : 1;
  const mm1 = size * one;
  const line = a < 1 ? a * mm1 : Infinity;
  return {
    load,
    mm1,
    present: a < 1 ? a * one : Infinity,
    p99: mm1 * Math.log(100),
    md1: line / 2,
    mg1: (line * (1 + cv2)) / 2,
    erlang: c,
    mmc: load < 1 ? (c * size) / servers / (1 - load) : Infinity,
    tail: load < 1 ? (Math.max(0, Math.log(100 * c)) * size) / servers / (1 - load) : Infinity,
    gg1: (line * (ca2 + cv2)) / 2,
  };
}
