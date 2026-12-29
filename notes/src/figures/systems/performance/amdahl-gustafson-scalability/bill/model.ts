// A job of 100 seconds on one core, run on more: the time it takes, and what
// every core-second of it was spent on. No DOM.

export interface Job {
  cores: number;
  /** Seconds that only one core can work. */
  serial: number;
  /** Seconds every core loses for each other core it works beside. */
  each: number;
  /** The same work done sooner, or the same time filled with more work. */
  grow: "work" | "time";
}

export const ONE = 100;
export const MAX_CORES = 64;
export const MAX_SERIAL = 50;
export const MAX_EACH = 1;

export interface Bill {
  time: number;
  /** Widths of the three slices, in seconds; they add up to time. */
  parallel: number;
  talk: number;
  /** Areas, in core-seconds; they add up to total. */
  work: number;
  idle: number;
  talking: number;
  total: number;
  speedup: number;
}

export function bill({ cores, serial, each, grow }: Job): Bill {
  const parallel = (ONE - serial) / (grow === "work" ? cores : 1);
  const talk = each * (cores - 1);
  const time = serial + parallel + talk;
  const work = serial + parallel * cores;
  return { time, parallel, talk, work, idle: serial * (cores - 1), talking: talk * cores, total: cores * time, speedup: work / time };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export const tidy = (j: Job): Job => ({
  cores: Math.round(clamp(j.cores, 1, MAX_CORES)),
  serial: clamp(j.serial, 0, MAX_SERIAL),
  each: clamp(j.each, 0, MAX_EACH),
  grow: j.grow === "time" ? "time" : "work",
});

/** Median seconds of the 5% kernel on 1 to 4 threads (raw.jsonl), for the same work and for work grown with the threads. */
export const RECORDED = {
  work: [2.204968, 1.156656, 0.815574, 0.636012],
  time: [2.17204, 2.178316, 2.214467, 2.191536],
};
/** The share of the kernel that is serial by construction. */
export const RECORDED_SERIAL = 5;
