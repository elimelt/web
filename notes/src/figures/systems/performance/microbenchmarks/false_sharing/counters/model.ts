// Four 8-byte counters in memory: which 64-byte lines they fall in, and what
// was measured for that layout. Only layouts that start at a line were timed.

import data from "./data.json" with { type: "json" };

export const LINE = 64;
export const COUNTER = 8;
export const THREADS = 4;
export const STRIDES = [8, 16, 32, 64, 128, 256] as const;
export const ROWS = 4;

export interface Row { line: number; at: (number | null)[]; writers: number }
export interface Timing { median: number; min: number; max: number }

export const offset = (thread: number, stride: number, start: number): number => start + thread * stride;

/** The four lines to draw: those that hold a counter, then the empty ones that follow. */
export function layout(stride: number, start: number): Row[] {
  const used = new Map<number, (number | null)[]>();
  for (let t = 0; t < THREADS; t++) {
    const o = offset(t, stride, start);
    const line = Math.floor(o / LINE);
    const cells = used.get(line) ?? Array<number | null>(LINE / COUNTER).fill(null);
    cells[(o % LINE) / COUNTER] = t;
    used.set(line, cells);
  }
  for (let next = Math.max(...used.keys()) + 1; used.size < ROWS; next++) used.set(next, Array<number | null>(LINE / COUNTER).fill(null));
  return [...used].sort((a, b) => a[0] - b[0]).map(([line, at]) => ({ line, at, writers: at.filter((t) => t !== null).length }));
}

export const timing = (stride: number, start: number): Timing | null => (start === 0 ? (data as Record<string, Timing>)[stride] ?? null : null);
