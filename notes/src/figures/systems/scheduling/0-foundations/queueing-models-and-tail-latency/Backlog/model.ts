// The work waiting at one worker with a queue of its own. Times are ms.
// With more workers, the same requests are shared out among more of them, so
// this worker keeps 16 in 20, or 16 in 32, of what it had.

import { BUSY, LONG, MEAN, P_LONG, SHORT, WORKERS, random } from "../Lanes/model.ts";

export type Workers = 16 | 20 | 32;
export const SPAN = 1500;
export const SETTLE = 3000;
/** Picked because one jam in it is as bad as the slowest 1% of requests meet. */
export const SEED = 16195;
/** Exact, from five_changes.py. */
export const P99: Record<Workers, number> = { 16: 119.612, 20: 71.948, 32: 40.696 };

export interface Arrival { at: number; long: boolean; found: number }

/** Requests that reach the worker, and the work each finds waiting there. */
export function arrivals(workers: Workers, seed = SEED, until = SETTLE + SPAN): Arrival[] {
  const u = random(seed);
  const out: Arrival[] = [];
  let now = 0;
  let last = 0;
  let left = 0;
  for (;;) {
    now -= (Math.log(1 - u()) * MEAN) / (BUSY / WORKERS);
    const long = u() < P_LONG;
    const kept = u() < WORKERS / workers;
    if (now > until) return out;
    if (!kept) continue;
    left = Math.max(0, left - (now - last));
    last = now;
    out.push({ at: now, long, found: left });
    left += long ? LONG : SHORT;
  }
}

export interface Trace { line: [number, number][]; long: [number, number][] }

/** The backlog every `step` ms and at each long request, over the stretch shown. */
export function trace(workers: Workers, step = 2): Trace {
  const all = arrivals(workers);
  const long = all.filter((a) => a.long && a.at >= SETTLE);
  const line: [number, number][] = [];
  let k = 0;
  const backlog = (t: number): number => {
    while (k + 1 < all.length && all[k + 1].at < t) k++;
    const a = all[k];
    return Math.max(0, a.found + (a.long ? LONG : SHORT) - (t - a.at));
  };
  let next = 0;
  for (let t = SETTLE; t <= SETTLE + SPAN; t += step) {
    for (; next < long.length && long[next].at < t; next++) {
      const x = long[next].at - SETTLE;
      line.push([x, long[next].found], [x, long[next].found + LONG]);
    }
    line.push([t - SETTLE, backlog(t)]);
  }
  return { line, long: long.map((a) => [a.at - SETTLE, a.found]) };
}
