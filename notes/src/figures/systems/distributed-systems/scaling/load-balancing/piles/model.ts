// Requests that stay: each joins the emptiest of the servers it looks at,
// chosen at random with replacement, ties at random.

import { random } from "../ages/model.ts";

export const SERVERS = 100;
export const MOST = 1000;

/** The server each of MOST requests joins, so that any number of them can be shown. */
export function join(looks: number, seed: number, servers = SERVERS, requests = MOST): number[] {
  const rnd = random(seed);
  const pick = () => Math.floor(rnd() * servers);
  const held = new Array<number>(servers).fill(0);
  return Array.from({ length: requests }, () => {
    let best = pick();
    let ties = 1;
    for (let k = 1; k < looks; k++) {
      const other = pick();
      if (held[other] < held[best]) {
        best = other;
        ties = 1;
      } else if (held[other] === held[best] && rnd() * ++ties < 1) best = other;
    }
    held[best]++;
    return best;
  });
}

export function counts(joined: number[], sent: number, servers = SERVERS): number[] {
  const held = new Array<number>(servers).fill(0);
  for (const s of joined.slice(0, sent)) held[s]++;
  return held;
}

/** Share of servers holding at least i of n requests when n is large (one per server on average). */
export function atLeast(looks: number, top = 8, steps = 4000): number[] {
  // ds_i/dt = s_{i-1}^d - s_i^d from t = 0 to 1, by the midpoint rule.
  let s = [1, ...new Array<number>(top).fill(0)];
  const slope = (v: number[]) => v.map((x, i) => (i ? v[i - 1] ** looks - x ** looks : 0));
  for (let t = 0; t < steps; t++) {
    const half = slope(s).map((k, i) => s[i] + k / steps / 2);
    s = slope(half).map((k, i) => s[i] + k / steps);
  }
  return s;
}
