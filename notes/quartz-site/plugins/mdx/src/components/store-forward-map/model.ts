// Store-to-load forwarding map: the geometry of one store and one load, and
// the cycles measured for that pair by stfwd_lat.c (no DOM here, so the
// tests and render.ts can use it in Node).
//
// The harness stores S bytes at a naturally aligned address and loads L bytes
// from d bytes after the store's first byte, for every d from -L to S. The
// store's data comes from the previous load, so cycles per step measure how
// long the load waits for the store.

import { GRID, SAMPLES } from "./data";

export { SAMPLES };
export const WIDTHS = [1, 2, 4, 8, 16, 32, 64] as const;
export const LINE = 64;

/** Line offset of the store in the harness: 32 for widths up to 32 bytes, 0 for 64. */
export const storeLineOffset = (s: number): number => (s === 64 ? 0 : 32);

/** Outcome thresholds in core cycles per step (see the note's method callout). */
export const ZERO_MAX = 2.5;
export const BLOCK_MIN = 12;

export type Relation = "disjoint" | "contained" | "partial";
export type Outcome = "independent" | "zero" | "forwarded" | "blocked";

export interface Cell {
  d: number;
  rel: Relation;
  overlap: number; // bytes the load shares with the store
  split: boolean; // the load crosses a 64-byte line
  med: number;
  q1: number;
  q3: number;
  outcome: Outcome;
}

export const isWidth = (x: number): boolean => (WIDTHS as readonly number[]).includes(x);

/** Load offsets measured for a pair: -L (just below the store) to S (just above). */
export function offsets(s: number, l: number): number[] {
  const out: number[] = [];
  for (let d = -l; d <= s; d++) out.push(d);
  return out;
}

export function overlap(s: number, l: number, d: number): number {
  return Math.max(0, Math.min(s, d + l) - Math.max(0, d));
}

export function relation(s: number, l: number, d: number): Relation {
  const o = overlap(s, l, d);
  if (o === 0) return "disjoint";
  return o === l ? "contained" : "partial";
}

/** Whether bytes [start, start + len) cross a 64-byte boundary. */
export const crossesLine = (start: number, len: number): boolean =>
  Math.floor(start / LINE) !== Math.floor((start + len - 1) / LINE);

export function outcome(rel: Relation, med: number): Outcome {
  if (rel === "disjoint") return "independent";
  if (med < ZERO_MAX) return "zero";
  return med < BLOCK_MIN ? "forwarded" : "blocked";
}

export function cells(s: number, l: number): Cell[] {
  const raw = GRID[`${s}x${l}`];
  if (!raw) throw new Error(`no data for ${s}x${l}`);
  return offsets(s, l).map((d, i) => {
    const rel = relation(s, l, d);
    const med = raw[3 * i];
    return {
      d,
      rel,
      overlap: overlap(s, l, d),
      split: crossesLine(storeLineOffset(s) + d, l),
      med,
      q1: raw[3 * i + 1],
      q3: raw[3 * i + 2],
      outcome: outcome(rel, med),
    };
  });
}

export function cellAt(s: number, l: number, d: number): Cell {
  const c = cells(s, l).find((x) => x.d === d);
  if (!c) throw new Error(`offset ${d} outside ${s}x${l}`);
  return c;
}

/** Contained offsets of a pair and how many of them did not wait for the store to commit. */
export function pairSummary(s: number, l: number): { contained: number; forwarded: number } {
  const inside = cells(s, l).filter((c) => c.rel === "contained");
  return { contained: inside.length, forwarded: inside.filter((c) => c.outcome !== "blocked").length };
}

/** Geometry facts that matter for wide stores, reported beside a contained load. */
export function insideFacts(s: number, l: number, d: number): string[] {
  if (relation(s, l, d) !== "contained" || s < 16) return [];
  const facts: string[] = [];
  if (Math.floor(d / 8) !== Math.floor((d + l - 1) / 8)) facts.push("crosses an 8-byte chunk");
  if (l >= 8 && d % l !== 0) facts.push(`offset is not a multiple of ${l}`);
  if (s === 64 && d + l > 32) facts.push(d >= 32 ? "in the upper 32 bytes" : "reaches the upper 32 bytes");
  return facts;
}

export const clampOffset = (s: number, l: number, d: number): number =>
  Math.max(-l, Math.min(s, Math.round(Number.isFinite(d) ? d : 0)));
