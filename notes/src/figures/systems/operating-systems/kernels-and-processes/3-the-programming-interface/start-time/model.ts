// The recorded start times, as the medians the drawing and the text use.

export interface Row { mib: number; huge?: number; rep: number; method: string; median_us: number; call_median_us: number }
export type Method = "fork+exec" | "vfork+exec" | "posix_spawn" | "fork+_exit";

const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Milliseconds to start and reap one child: the median over repetitions of each repetition's median. */
export function start(rows: Row[], method: Method, mib: number, huge = 0, field: "median_us" | "call_median_us" = "median_us"): number {
  const v = rows.filter((r) => r.method === method && r.mib === mib && (r.huge ?? 0) === huge).map((r) => r[field]);
  if (v.length !== 5) throw new Error(`${method} at ${mib} MiB: ${v.length} repetitions`);
  return median(v) / 1000;
}

/** What the benchmark itself holds when it is asked to add nothing. */
export const EMPTY = 2;
export const held = (mib: number): number => mib || EMPTY;
