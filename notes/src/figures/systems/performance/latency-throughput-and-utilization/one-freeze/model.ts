// One freeze in three servers of different load. Each request needs 1 ms and
// arrives when the recorded run's own schedule says; the waits are computed.

export const FREEZE = 100;
export const LOADS = [0.5, 0.8, 0.9];
/** The strip shows this stretch of the run, in ms. */
export const FROM = 3100;
export const TO = 7000;
export const FIRST = 3150;
export const LAST = 5600;
export const START = 4975;
const RUN = 1;
const WORK = 1;

const MASK = (1n << 64n) - 1n;

/** The client's Poisson schedule (splitmix64, same seed), in ms, up to `until`. */
export function schedule(load: number, run = RUN, until = 7600): number[] {
  let state = BigInt((run * 1000 + Math.trunc(load * 100)) * 7919 + 13);
  const out: number[] = [];
  let t = 0;
  for (;;) {
    state = (state + 0x9e3779b97f4a7c15n) & MASK;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
    z ^= z >> 31n;
    t += (-Math.log((Number(z >> 11n) + 1) / 9007199254740992) / (load * 1000)) * 1e9;
    if (t / 1e6 >= until) return out;
    out.push(t / 1e6);
  }
}

/** When the server would have nothing left to do, just after each arrival. */
export function freeTimes(arrivals: number[], at = Infinity): number[] {
  let free = 0;
  let frozen = false;
  return arrivals.map((a) => {
    if (!frozen && a >= at) {
      free = Math.max(free, at) + FREEZE;
      frozen = true;
    }
    free = Math.max(free, a) + WORK;
    return free;
  });
}

/** What a request arriving at each of the times would wait (times ascending). */
export function waitsAt(arrivals: number[], times: number[], at = Infinity): number[] {
  const free = freeTimes(arrivals, at);
  let i = 0;
  return times.map((t) => {
    while (i < arrivals.length && arrivals[i] <= t) i++;
    let f = i ? free[i - 1] : 0;
    // frozen since the last arrival
    if (t >= at && (!i || arrivals[i - 1] < at)) f = Math.max(f, at) + FREEZE;
    return Math.max(0, f - t);
  });
}

export interface Aftermath {
  /** ms from the start of the freeze until the two servers agree again */
  ms: number;
  /** requests answered later than they would have been */
  late: number;
}

export function aftermath(arrivals: number[], at: number): Aftermath {
  const calm = freeTimes(arrivals);
  const frozen = freeTimes(arrivals, at);
  let late = 0;
  let back = at + FREEZE;
  arrivals.forEach((a, i) => {
    const hit = a >= at ? frozen[i] > calm[i] + 1e-7 : calm[i] > at;
    if (!hit) return;
    late++;
    back = Math.max(back, a >= at ? frozen[i] : at + FREEZE);
  });
  return { ms: back - at, late };
}
