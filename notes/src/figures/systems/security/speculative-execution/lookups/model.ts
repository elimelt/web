// Four lookups, one after another: fetch a table's size from memory, compare, read an entry. Time is in trips to memory.
// Each step starts as soon as what it waits for is there. With no mitigation, an entry is read without waiting for its check.

export type Fix = "none" | "mask" | "fence";
export interface Lookup {
  /** When the size is asked for, and when it arrives and the check is decided. */
  asked: number;
  decided: number;
  /** When the entry is read. */
  from: number;
  to: number;
  /** Read before its own check was decided. */
  early: boolean;
}

export const COUNT = 4;
/** An entry comes from the cache. Drawn longer than it is, so that it can be seen. */
export const ENTRY = 0.12;

export function schedule(fix: Fix, linked: boolean, count = COUNT): Lookup[] {
  const all: Lookup[] = [];
  let entry = 0; // when the last entry was there
  let open = 0; // when the last fence let later work start
  for (let k = 0; k < count; k++) {
    const asked = Math.max(open, linked ? entry : 0);
    const decided = asked + 1;
    const from = fix === "none" ? entry : Math.max(entry, decided);
    if (fix === "fence") open = from;
    entry = from + ENTRY;
    all.push({ asked, decided, from, to: entry, early: from < decided });
  }
  return all;
}

export const total = (all: Lookup[]): number => Math.max(...all.flatMap((l) => [l.decided, l.to]));
export const guesses = (all: Lookup[]): number => all.filter((l) => l.early).length;
