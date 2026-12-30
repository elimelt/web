// A quotient filter of eight slots holding the six words of the puzzle. The first
// HOME bits of a hash number the slot it belongs in; the next REST bits are stored.

import { fnv } from "../letters/model.ts";

export const HOME = 3;
export const REST = 4;

export interface Slot { full: boolean; rest: number; wanted: boolean; same: boolean; pushed: boolean }

/** The first seven bits of the word's hash, whose bit 24 is the one the puzzle asks for. */
export const hash = (word: string): number => fnv(word) >>> (32 - HOME - REST);

/** Puts the hashes in order, each in its home or in the first free slot after it. No table here wraps around. */
export function fill(hashes: number[], homeBits = HOME, restBits = REST): Slot[] {
  const slots: Slot[] = Array.from({ length: 1 << homeBits }, () => ({ full: false, rest: 0, wanted: false, same: false, pushed: false }));
  let next = 0;
  let last = -1;
  for (const h of [...hashes].sort((a, b) => a - b)) {
    const home = h >> restBits;
    const at = Math.max(next, home);
    if (at >= slots.length) throw new Error("runs past the end");
    slots[home].wanted = true;
    Object.assign(slots[at], { full: true, rest: h & ((1 << restBits) - 1), same: home === last, pushed: at !== home });
    next = at + 1;
    last = home;
  }
  return slots;
}

/** Reads the whole hashes back from the slots alone: the wanted homes and the runs come in the same order. */
export function read(slots: Slot[], restBits = REST): number[] {
  const homes = slots.flatMap((s, i) => (s.wanted ? [i] : []));
  let run = -1;
  return slots.filter((s) => s.full).map((s) => {
    if (!s.same) run++;
    return (homes[run] << restBits) | s.rest;
  });
}

export const bits = (n: number, width: number): string => n.toString(2).padStart(width, "0");
