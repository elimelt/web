// ALOHA's vulnerable period, in the infinite-population model: the other
// stations' attempts, new or retried, arrive as a Poisson process of rate G
// per frame time, and every frame lasts one frame time.
//
// Pure ALOHA sends at arrival, so a frame starting at t overlaps every frame
// that starts in (t - 1, t + 1): a vulnerable period of two frame times, and a
// frame survives with probability e^{-2G}. Slotted ALOHA holds each arrival
// until the next slot boundary, so frames overlap only when they share a slot:
// a vulnerable period of one slot, survival e^{-G}. Throughput is the load
// times the survival probability. No DOM access here, so the tests and
// render.ts can run it.

import { mulberry32 } from "../../shared/random";

export type Mode = "pure" | "slotted";

/** The loads the reader can choose, in attempts per frame time. */
export const LOADS: number[] = [0.25, 0.5, 1, 2];

/** Frame times simulated for the long-run share of safe start times. */
export const LONG = 4000;

/** Arrival times in [from, to), sorted: exponential gaps of mean 1/G. */
export function arrivals(G: number, from: number, to: number, rand: () => number): number[] {
  const out: number[] = [];
  if (G <= 0) return out;
  let t = from;
  for (;;) {
    t += -Math.log(1 - rand()) / G;
    if (t >= to) return out;
    out.push(t);
  }
}

/** Where a frame that arrives at t starts: at once (pure) or at the next slot boundary (slotted). */
export const startOf = (mode: Mode, t: number): number => (mode === "slotted" ? Math.ceil(t) : t);

/** The other stations' frame starts for one run: the same arrivals under either protocol. */
export function others(mode: Mode, G: number, from: number, to: number, seed: number): number[] {
  return arrivals(G, from, to, mulberry32(seed)).map((t) => startOf(mode, t));
}

/** The interval of start times that would overlap a frame starting at t. */
export function vulnerable(mode: Mode, t: number): [number, number] {
  return mode === "slotted" ? [t, t + 1] : [t - 1, t + 1];
}

/** Indices of the starts that collide with a frame starting at t. */
export function hits(mode: Mode, t: number, starts: number[]): number[] {
  const out: number[] = [];
  starts.forEach((u, i) => {
    if (mode === "slotted" ? u === t : Math.abs(u - t) < 1) out.push(i);
  });
  return out;
}

/**
 * The start times in [from, to) at which a frame would meet no other frame,
 * as disjoint intervals. Pure: [from, to) minus every (u - 1, u + 1).
 * Slotted: the slots [s, s + 1) that no other frame starts in.
 */
export function safeIntervals(mode: Mode, starts: number[], from: number, to: number): [number, number][] {
  if (mode === "slotted") {
    const taken = new Set(starts);
    const out: [number, number][] = [];
    for (let s = Math.ceil(from); s + 1 <= to; s++) if (!taken.has(s)) out.push([s, s + 1]);
    return out;
  }
  const blocked = starts.map((u) => [u - 1, u + 1] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let cur = from;
  for (const [a, b] of blocked) {
    if (b <= cur) continue;
    if (a >= to) break;
    if (a > cur) out.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (cur < to) out.push([cur, to]);
  return out;
}

const length = (xs: [number, number][]): number => xs.reduce((a, [x, y]) => a + (y - x), 0);

/** The share of start times in [from, to) that survive (for slotted, the share of whole slots). */
export function safeShare(mode: Mode, starts: number[], from: number, to: number): number {
  const span = mode === "slotted" ? Math.floor(to) - Math.ceil(from) : to - from;
  return span > 0 ? length(safeIntervals(mode, starts, from, to)) / span : 0;
}

/** The safe share over LONG frame times of the same simulation, from its own seeded run. */
export function longRun(mode: Mode, G: number, seed: number): number {
  const s = others(mode, G, -2, LONG + 2, (seed * 2654435761) ^ 0x5a5a5a5a);
  return safeShare(mode, s, 0, LONG);
}

/** The probability that a frame survives: e^{-2G} (pure) or e^{-G} (slotted). */
export const survival = (mode: Mode, G: number): number => Math.exp(mode === "pure" ? -2 * G : -G);

/** Throughput S = G times the survival probability. */
export const closed = (mode: Mode, G: number): number => G * survival(mode, G);

/**
 * Stacks frames into lanes so overlapping frames sit on separate rows: each
 * frame takes the lowest lane whose previous frame has ended. Starts must be
 * sorted.
 */
export function lanes(starts: number[]): number[] {
  const ends: number[] = [];
  return starts.map((t) => {
    let lane = ends.findIndex((e) => e <= t);
    if (lane < 0) {
      lane = ends.length;
      ends.push(0);
    }
    ends[lane] = t + 1;
    return lane;
  });
}
