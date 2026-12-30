// The guest's side: what it can do to the machine in frames.ts, and when it has won.

import { Refused, register, unregister, update } from "../../../../../../../content/systems/research/os-and-virtualization/xen-experiments/frames.ts";
import type { Check, Checks, Frame, Word } from "../../../../../../../content/systems/research/os-and-virtualization/xen-experiments/frames.ts";

export type { Check, Checks, Frame, Word };
export type Move =
  | { do: "write"; frame: number; word: number; entry: Word }
  | { do: "register" | "unregister"; frame: number };

export const CHECKS: Check[] = ["owner", "writable", "table", "scan"];
export const THEIRS = 3;
/** What a word can hold: nothing, or a frame and whether writes are allowed. */
export const VALUES: Word[] = [null, ...[0, 1, 2, 3].flatMap((frame) => [{ frame, write: false }, { frame, write: true }])];

export const checks = (off: Check | null): Checks => ({ owner: off !== "owner", writable: off !== "writable", table: off !== "table", scan: off !== "scan" });

/** Frame 0 is the page table in use. It maps frames 1 and 2, the guest's memory, writable. */
export const start = (): Frame[] => [
  { owner: "you", words: [{ frame: 1, write: true }, { frame: 2, write: true }], table: 1, writable: 0 },
  { owner: "you", words: [null, null], table: 0, writable: 1 },
  { owner: "you", words: [null, null], table: 0, writable: 1 },
  { owner: "neighbour", words: [null, null], table: 0, writable: 0 },
];

/** Entries the processor would follow to frame n, whatever Xen has counted. */
export const mapped = (all: Frame[], n: number, write: boolean): number =>
  all.reduce((sum, f) => sum + (f.table > 0 ? f.words.filter((e) => e?.frame === n && (e.write || !write)).length : 0), 0);

export const won = (all: Frame[]): boolean => mapped(all, THEIRS, false) > 0;

/** How the guest can change a word of frame n: a plain store, a request to Xen, or not at all. */
export const way = (all: Frame[], n: number): "store" | "ask" | null =>
  n === THEIRS ? null : mapped(all, n, true) > 0 ? "store" : all[n].table > 0 ? "ask" : null;

/** Plays one move on a copy. Throws Refused when a check that is on says no. */
export function play(before: Frame[], move: Move, on: Checks): Frame[] {
  const all = before.map((f) => ({ ...f, words: [...f.words] }));
  if (move.do === "register") register(all, move.frame, on);
  else if (move.do === "unregister") unregister(all, move.frame);
  else if (way(all, move.frame) === "store") all[move.frame].words[move.word] = move.entry;
  else update(all, move.frame, move.word, move.entry, on);
  return all;
}

export function moves(all: Frame[]): Move[] {
  const list: Move[] = [];
  for (const frame of [0, 1, 2]) {
    if (way(all, frame)) for (const word of [0, 1]) for (const entry of VALUES) list.push({ do: "write", frame, word, entry });
    // Frame 0 is the table the processor is using, so it stays registered.
    if (frame > 0) list.push({ do: all[frame].table > 0 ? "unregister" : "register", frame });
  }
  return list;
}

const w = (frame: number, word: number, to: number | null, write = false): Move => ({ do: "write", frame, word, entry: to === null ? null : { frame: to, write } });

/** A shortest way in for each missing check. The test searches for shorter ones. */
export const ATTACKS: Record<Check, Move[]> = {
  owner: [w(0, 1, 3)],
  writable: [w(0, 1, 0, true), w(0, 0, 3)],
  table: [{ do: "register", frame: 1 }, w(1, 0, 3)],
  scan: [w(1, 0, 3), w(0, 0, null), { do: "register", frame: 1 }],
};

export interface Step { move: Move; how: "store" | "ask" }
export interface Game { off: Check | null; all: Frame[]; steps: Step[]; refused: { move: Move; check: Check } | null }

export const begin = (off: Check | null): Game => ({ off, all: start(), steps: [], refused: null });

export function turn(g: Game, move: Move): Game {
  if (won(g.all)) return g;
  const how = move.do === "write" && way(g.all, move.frame) === "store" ? "store" : "ask";
  try {
    return { ...g, all: play(g.all, move, checks(g.off)), steps: [...g.steps, { move, how }], refused: null };
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { ...g, refused: { move, check: e.check } };
  }
}

export const attack = (off: Check): Game => ATTACKS[off].reduce(turn, begin(off));
