// Address-space layout randomization measured from 20,000 executions of one
// program, PIE and non-PIE, on Linux 6.18. No DOM access: the tests and
// render.ts run this in Node.
//
// For a region, the samples give a lowest and highest address and an
// alignment g (the gcd of the differences between samples). The number of
// places the region can start is N = (max - min) / g + 1, and log2(N) is the
// randomization in bits. The same summary of the difference between two
// regions says how much of one is still unknown once the other is leaked: a
// difference that never changes (N = 1) means the second address follows
// exactly from the first.

import { DATA, type Binary } from "./data";

export type Bin = "pie" | "nopie";
export const BINS: Bin[] = ["pie", "nopie"];
export const BITS = 48;
export const KEYS = ["text", "brk", "stack", "argv", "mmap", "libc", "vdso", "malloc"] as const;
export type Key = (typeof KEYS)[number];

/** Parses Python's hex(), including a leading minus sign. */
export const fromHex = (h: string): number => (h.startsWith("-") ? -parseInt(h.slice(3), 16) : parseInt(h.slice(2), 16));

/** Binary entropy of a bit that is 1 with probability p, in bits. */
export function entropy(p: number): number {
  if (p <= 0 || p >= 1) return 0;
  return -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p));
}

/** Places a region can start: (max - min) / align + 1, or 1 if it never moved. */
export function positions(min: number, max: number, align: number): number {
  return align === 0 ? 1 : Math.round((max - min) / align) + 1;
}

export interface RegionStats {
  key: Key;
  name: string;
  /** P(bit b = 1), b = 0..47. */
  p1: number[];
  example: number;
  align: number;
  positions: number;
  bits: number;
}

export function regions(bin: Bin): RegionStats[] {
  const b: Binary = DATA[bin];
  return b.regions.map((r, i) => {
    const n = positions(fromHex(r.min), fromHex(r.max), r.align);
    return { key: KEYS[i], name: r.name, p1: r.ones.map((c) => c / b.n), example: fromHex(r.example), align: r.align, positions: n, bits: Math.log2(n) };
  });
}

export interface PairStats {
  distinct: number;
  positions: number;
  bits: number;
}

/** The difference between regions i and j over the same runs (order does not matter for the counts). */
export function pair(bin: Bin, i: number, j: number): PairStats {
  const [a, b] = i < j ? [i, j] : [j, i];
  const p = DATA[bin].pairs[`${a}-${b}`];
  const n = positions(fromHex(p.min), fromHex(p.max), p.align);
  return { distinct: p.distinct, positions: n, bits: Math.log2(n) };
}

/** Sets of regions whose addresses keep a constant offset from each other in every run. */
export function groups(bin: Bin): number[][] {
  const parent = KEYS.map((_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (let i = 0; i < KEYS.length; i++) for (let j = i + 1; j < KEYS.length; j++) if (pair(bin, i, j).distinct === 1) parent[find(j)] = find(i);
  const out = new Map<number, number[]>();
  KEYS.forEach((_, i) => out.set(find(i), [...(out.get(find(i)) ?? []), i]));
  return [...out.values()].filter((g) => g.length > 1);
}

export type Status = "leaked" | "exact" | "partial" | "independent" | "fixed";
export interface Knowledge {
  status: Status;
  /** Places still possible, and log2 of that. */
  positions: number;
  bits: number;
}

/**
 * What an attacker knows about each region after leaking region `leak` (or
 * nothing, for null). A region whose address never changes is fixed. Given
 * the leak, a region has at most as many places as its difference from the
 * leaked region takes; partial means at least one bit fewer than alone.
 */
export function afterLeak(bin: Bin, leak: number | null): Knowledge[] {
  const rs = regions(bin);
  return rs.map((r, i) => {
    if (i === leak) return { status: "leaked", positions: 1, bits: 0 };
    if (r.positions === 1) return { status: "fixed", positions: 1, bits: 0 };
    if (leak === null) return { status: "independent", positions: r.positions, bits: r.bits };
    const d = pair(bin, i, leak);
    if (d.distinct === 1) return { status: "exact", positions: 1, bits: 0 };
    if (d.positions < r.positions / 2) return { status: "partial", positions: d.positions, bits: d.bits };
    return { status: "independent", positions: r.positions, bits: r.bits };
  });
}

export interface Odds {
  /** Probability that one guess is right. */
  guess: number;
  /** Average tries when every try faces the same layout (a forking server): (N + 1) / 2. */
  forking: number;
  /** Average tries when every try faces a fresh layout (re-executed each time): N. */
  fresh: number;
}

export function odds(positions: number): Odds {
  return { guess: 1 / positions, forking: (positions + 1) / 2, fresh: positions };
}

export function alignLabel(align: number): string {
  if (align === 0) return "fixed";
  if (align === 4096) return "page aligned";
  if (align === 2 << 20) return "2 MiB aligned";
  if (align >= 1 << 20 && align % (1 << 20) === 0) return `${align / (1 << 20)} MiB aligned`;
  if (align >= 1024 && align % 1024 === 0) return `${align / 1024} KiB aligned`;
  return `${align}-byte aligned`;
}
