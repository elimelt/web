// What a stream costs as its pieces grow: a price for every call, a price for
// every byte, and the memory that the pieces fill while they wait.

import data from "./data.json" with { type: "json" };

export interface Measured { size: number; ms: number; min: number; max: number }
export const MEASURED: Measured[] = data.measured;

export const GIB = 2 ** 30;
/** The axis runs from 64 bytes to 1 GiB, one step for each doubling. */
export const FIRST = 6;
export const LAST = 30;
export const L2 = 2 ** 21;

const at = (size: number): Measured => MEASURED.find((m) => m.size === size)!;

export const calls = (size: number): number => GIB / size;
/** Milliseconds for one more call, from the medians at 4 KiB and 256 KiB. */
export const PER_CALL = (at(4096).ms - at(262144).ms) / (calls(4096) - calls(262144));
/** Milliseconds per GiB that no piece size removes. */
export const BYTES = at(262144).ms - calls(262144) * PER_CALL;

export const callTime = (size: number): number => calls(size) * PER_CALL;
export const modelTime = (size: number): number => BYTES + callTime(size);

export type Time = { ms: number; from: "measured" | "model" } | null;
/** A median where there is one, the two prices below the L2, and nothing beyond it. */
export function time(size: number): Time {
  const m = at(size);
  if (m) return { ms: m.ms, from: "measured" };
  return size < L2 / 2 ? { ms: modelTime(size), from: "model" } : null;
}

/** Where a size stands on the axis, from 0 to 1. */
export const place = (size: number): number => (Math.log2(size) - FIRST) / (LAST - FIRST);

export function bytes(n: number): string {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n >= 100 || Number.isInteger(n) ? Math.round(n) : n.toPrecision(3).replace(/\.?0+$/, "")} ${units[i]}`;
}
