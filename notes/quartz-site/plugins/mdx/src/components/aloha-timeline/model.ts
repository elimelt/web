// ALOHA on a timeline: the infinite-population model in which every
// transmission attempt, new or retried, is a point of a Poisson process of
// rate G per frame time. Each frame lasts one frame time.
//
// Pure ALOHA: a frame sent at t succeeds iff no other attempt starts in
// (t - 1, t + 1), so S = G e^{-2G}. Slotted ALOHA: attempts start only at slot
// boundaries, a slot succeeds iff exactly one attempt falls in it, so
// S = G e^{-G}. No DOM access here, so the tests and render.ts can run it.

import { mulberry32 } from "../../shared/random";

export type Mode = "pure" | "slotted";

export interface Frame {
  /** start time in frame times */
  t: number;
  ok: boolean;
}

/** The load slider's stops, in frames per frame time. */
export const LOADS: number[] = [
  0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3,
];

/** Frame times simulated for the measured point. */
export const MEASURE_FRAMES = 20000;

export const closed = (mode: Mode, G: number): number => (mode === "pure" ? G * Math.exp(-2 * G) : G * Math.exp(-G));

/** The load at which throughput peaks, and the peak: 1/(2e) at G = 1/2, 1/e at G = 1. */
export const peak = (mode: Mode): { G: number; S: number } =>
  mode === "pure" ? { G: 0.5, S: 1 / (2 * Math.E) } : { G: 1, S: 1 / Math.E };

/** Poisson(lambda) by multiplying uniforms (Knuth); fine for lambda up to a few. */
function poisson(lambda: number, rand: () => number): number {
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = rand();
  while (p > limit) {
    k++;
    p *= rand();
  }
  return k;
}

/**
 * Attempt start times in [from, to), sorted. Pure: exponential gaps of mean
 * 1/G. Slotted: a Poisson(G) count at each integer slot boundary.
 */
export function attempts(mode: Mode, G: number, from: number, to: number, rand: () => number): number[] {
  const out: number[] = [];
  if (G <= 0) return out;
  if (mode === "slotted") {
    for (let s = Math.ceil(from); s < to; s++) {
      const k = poisson(G, rand);
      for (let i = 0; i < k; i++) out.push(s);
    }
    return out;
  }
  let t = from;
  for (;;) {
    t += -Math.log(1 - rand()) / G;
    if (t >= to) return out;
    out.push(t);
  }
}

/**
 * Marks each attempt as a success or a collision. Times must be sorted. A
 * frame collides with any other frame whose start is less than one frame time
 * away; slotted frames collide exactly when they share a slot, which is the
 * same rule because their starts are integers.
 */
export function classify(times: number[]): Frame[] {
  return times.map((t, i) => {
    const prev = i > 0 ? t - times[i - 1] : Infinity;
    const next = i < times.length - 1 ? times[i + 1] - t : Infinity;
    return { t, ok: prev >= 1 && next >= 1 };
  });
}

/**
 * The frames that overlap the window [0, span), from a run that starts one
 * frame time early and ends one late so frames near the edges are judged
 * against their real neighbours.
 */
export function windowFrames(mode: Mode, G: number, span: number, seed: number): Frame[] {
  const rand = mulberry32(seed);
  const all = classify(attempts(mode, G, -2, span + 1, rand));
  return all.filter((f) => f.t > -1 && f.t < span);
}

/** Successes per frame time over `frames` frame times, from its own seeded run. */
export function measure(mode: Mode, G: number, frames: number, seed: number): { S: number; se: number } {
  const rand = mulberry32((seed * 2654435761) ^ 0x5a5a5a5a);
  const fs = classify(attempts(mode, G, -1, frames + 1, rand));
  let ok = 0;
  for (const f of fs) if (f.ok && f.t >= 0 && f.t < frames) ok++;
  const S = ok / frames;
  // Successes in disjoint frame times are close to independent; the standard
  // error of a proportion over `frames` trials is a fair summary of the noise.
  return { S, se: Math.sqrt(Math.max(S * (1 - S), 1e-9) / frames) };
}

/**
 * Stacks frames into lanes so overlapping frames sit on separate rows: each
 * frame takes the lowest lane whose previous frame has ended.
 */
export function lanes(frames: Frame[]): number[] {
  const ends: number[] = [];
  return frames.map((f) => {
    let lane = ends.findIndex((e) => e <= f.t);
    if (lane < 0) {
      lane = ends.length;
      ends.push(0);
    }
    ends[lane] = f.t + 1;
    return lane;
  });
}
