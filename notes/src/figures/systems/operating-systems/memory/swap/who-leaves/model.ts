// Rounds of one program on a machine with 128 MB for programs, recorded on
// Linux 7.4 for each size, each place for pages and two kinds of contents.

import recorded from "./recorded.json" with { type: "json" };

export const ROOM = 128;
export const CODE = 24;
export const STEP = 24;
export const MOST = 120;

export type Place = "none" | "disk" | "zram" | "zswap";
export interface State {
  place: Place;
  idle: number;
  busy: number;
  /** The program's memory holds random bytes. */
  random: boolean;
}

/** One recording, in MB. Moves are per round, the rest is where pages lay at the end. */
export interface Run {
  killed?: number;
  file: number;
  in: number;
  out: number;
  unpack?: number;
  pack?: number;
  kept?: number;
  code: number;
  busy: number;
  idle: number;
  pool: number;
  first: number;
}

const RUNS = recorded as Record<string, Partial<Run>>;
export const START: State = { place: "none", idle: 96, busy: 24, random: false };

export const size = (s: State): number => CODE + s.idle + s.busy;

/** The recording for a state. What has room for everything was recorded once. */
export function run(s: State): Run {
  const fits: Run = { file: 0, in: 0, out: 0, code: CODE, busy: s.busy, idle: s.idle, pool: 0, first: 0 };
  if (size(s) <= CODE + 96) return fits;
  if (s.place === "none" && s.idle + s.busy > 144) return { ...fits, killed: 1 };
  const kind = s.random && (s.place === "zram" || s.place === "zswap") ? "random" : "mix";
  const r = RUNS[`${s.place} ${kind} ${s.idle} ${s.busy}`];
  if (!r) throw new Error(`no recording for ${JSON.stringify(s)}`);
  return { ...fits, ...r };
}

/** What crosses to and from the disk in a round, and what is packed and unpacked in memory. */
export function moves(s: State): { read: number; write: number; memory: number; code: number } {
  const r = run(s);
  if (s.place === "zram") return { read: r.file, write: 0, memory: r.in + r.out, code: r.file };
  return { read: r.file + r.in, write: r.out, memory: (r.unpack ?? 0) + (r.pack ?? 0), code: r.file };
}

export function parse(text: string): State {
  const [place, idle, busy, random] = text.split(" ");
  return { place: place as Place, idle: Number(idle), busy: Number(busy), random: random === "random" };
}
