// Replays the recorded Spectre variant 1 runs of leak.c: decodes data.ts and
// computes, for the first R rounds of one secret byte, how many rounds read
// each of the 256 probe lines as cached, and the majority-vote guess.
//
// Vote rule (the same as test/spectre-probe.reference.py): the guess is the
// line with the highest count; among equal counts the lowest line value wins;
// if no line read as cached in any of the R rounds there is no guess (null),
// which counts as wrong. leak.c already left out each round's training value.
//
// No DOM access: the tests and render.ts run this in Node.

import { RUNS, type RawRun } from "./data";

export type Mode = "plain" | "lfence" | "mask";
export const MODES: Mode[] = ["plain", "lfence", "mask"];
export const MODE_LABEL: Record<Mode, string> = { plain: "No fence", lfence: "LFENCE after check", mask: "Index masking" };

/** Width of leak.c's histogram buckets in cycles, and the last bucket, which holds every slower load. */
export const BUCKET = 1;
export const OVERFLOW = 399;

export interface Run {
  mode: Mode;
  threshold: number;
  hitMedian: number;
  missMedian: number;
  rounds: number;
  secret: string;
  /** 400 one-cycle buckets; bucket 399 counts loads of 399 cycles or more. */
  hit: number[];
  miss: number[];
  /** lines[k]: each probe line that ever read as cached for byte k, with a 0/1 flag per round. */
  lines: { v: number; cached: Uint8Array }[][];
}

function dense(pairs: [number, number][]): number[] {
  const h = new Array<number>(OVERFLOW + 1).fill(0);
  for (const [i, c] of pairs) h[i] = c;
  return h;
}

export function decode(mode: Mode, raw: RawRun): Run {
  const lines = raw.lines.map((s) =>
    s
      ? s.split(" ").map((e) => {
          const cached = new Uint8Array(raw.rounds);
          for (let r = 0; r < raw.rounds; r++) cached[r] = (parseInt(e[2 + (r >> 2)], 16) >> (r & 3)) & 1;
          return { v: parseInt(e.slice(0, 2), 16), cached };
        })
      : [],
  );
  return { mode, threshold: raw.threshold, hitMedian: raw.hitMedian, missMedian: raw.missMedian, rounds: raw.rounds, secret: raw.secret, hit: dense(raw.hit), miss: dense(raw.miss), lines };
}

const cache = new Map<Mode, Run>();
export function run(mode: Mode): Run {
  let r = cache.get(mode);
  if (!r) cache.set(mode, (r = decode(mode, RUNS[mode])));
  return r;
}

/** The recorded rounds of byte k as lists of cached lines, in recorded order (the JSON's bytes[k]). */
export function roundsOf(r: Run, k: number): number[][] {
  const out: number[][] = Array.from({ length: r.rounds }, () => []);
  for (const { v, cached } of r.lines[k]) cached.forEach((c, i) => c && out[i].push(v));
  return out;
}

/** For each of the 256 probe lines, in how many of the first R rounds it read as cached. */
export function counts(r: Run, k: number, R: number): number[] {
  const c = new Array<number>(256).fill(0);
  const n = Math.max(0, Math.min(R, r.rounds));
  for (const { v, cached } of r.lines[k]) {
    let s = 0;
    for (let i = 0; i < n; i++) s += cached[i];
    c[v] = s;
  }
  return c;
}

export interface Guess {
  value: number | null;
  count: number;
  /** How many lines share the top count (more than 1 means the tie rule decided). */
  tied: number;
}

export function vote(c: number[]): Guess {
  let best = 0, value: number | null = null, tied = 0;
  for (let v = 0; v < c.length; v++) {
    if (c[v] > best) { best = c[v]; value = v; tied = 1; }
    else if (c[v] === best && best > 0) tied++;
  }
  return { value, count: best, tied };
}

export function recover(r: Run, R: number): (number | null)[] {
  return r.secret.split("").map((_, k) => vote(counts(r, k, R)).value);
}

export function correct(r: Run, R: number): number {
  return recover(r, R).filter((g, k) => g === r.secret.charCodeAt(k)).length;
}

/** Sums of `width` adjacent buckets below the overflow bucket, then the overflow bucket on its own. */
export function bins(h: number[], width: number): { lo: number; hi: number; count: number }[] {
  const out: { lo: number; hi: number; count: number }[] = [];
  for (let lo = 0; lo < OVERFLOW; lo += width) {
    const hi = Math.min(lo + width, OVERFLOW);
    let s = 0;
    for (let i = lo; i < hi; i++) s += h[i];
    out.push({ lo, hi, count: s });
  }
  out.push({ lo: OVERFLOW, hi: Infinity, count: h[OVERFLOW] });
  return out;
}

/** Share of the calibration loads on each side of the threshold (a load at or below it reads as cached). */
export function split(h: number[], threshold: number): { cached: number; total: number } {
  let cached = 0, total = 0;
  h.forEach((c, i) => {
    total += c;
    if (i <= threshold) cached += c;
  });
  return { cached, total };
}
