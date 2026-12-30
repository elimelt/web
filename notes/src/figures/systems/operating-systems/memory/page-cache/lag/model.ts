// Recorded copies of a 4,000 MiB file to a disk that writes 150 MB a second. Ten points a second:
// how much the program had handed over, and how much of it the disk had.
import data from "./runs.json" with { type: "json" };

export interface Run { done: number; safe: number; said: number[]; disk: number[]; fsync: [number, number][] }
export type Kind = "plain" | "limit" | "steady";
export const TOTAL = 4000;
/** The time axis ends here, for every run. */
export const END = 32;
export const runs = data as unknown as Record<Kind | "steady8" | "dontcache", Run>;
export const NAMES: Record<Kind, string> = { plain: "Linux as it comes", limit: "dirty limit of 256 MB", steady: "a program that waits for the disk" };

export interface Moment { said: number; disk: number; gap: number }
export function at(run: Run, t: number): Moment {
  const pick = (v: number[]) => {
    const x = Math.max(0, t) * 10;
    const i = Math.floor(x);
    if (i >= v.length - 1) return v[v.length - 1];
    return v[i] + (v[i + 1] - v[i]) * (x - i);
  };
  const said = pick(run.said);
  const disk = Math.min(pick(run.disk), said);
  return { said, disk, gap: said - disk };
}

export const percent = (mb: number): number => Math.floor((100 * mb) / TOTAL + 1e-9);

/** Megabytes in the file's own unit, as people say them. */
export const size = (mb: number): string => (mb >= 995 ? `${(mb / 1000).toFixed(1)} GB` : `${Math.round(mb)} MB`);

/** "plain 1.5" */
export function parse(state: string): { kind: Kind; t: number } {
  const [k, t] = state.split(" ");
  const kind = (k in NAMES ? k : "plain") as Kind;
  const n = Number(t);
  return { kind, t: Number.isFinite(n) ? Math.min(END, Math.max(0, n)) : 1 };
}
