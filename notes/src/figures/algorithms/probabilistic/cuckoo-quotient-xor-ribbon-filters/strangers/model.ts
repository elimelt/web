// Words that were never put in, asked of one filter after another. Filter 0 is
// the puzzle. Each further one has eight letters of its own and another bit of hash.

import { WORDS, bitOf, fnv, right, setting, settle, type Setting } from "../letters/model.ts";

export const STRANGERS = "art bar bat bug bun but got gut nor not nut oar our rag ran rob rot rub run tan".split(" ");
export const ROWS = 4;

/** MurmurHash3's finalizer, to draw more bits from the same 32-bit hash. */
export function fmix(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export const bitFor = (row: number) => (word: string): number => (row ? (fmix(fnv(word)) >>> (row - 1)) & 1 : bitOf(word));

export interface Row { at: Setting; asked: string[]; passed: string[] }

export function sieve(first: string): Row[] {
  let asked = STRANGERS;
  return Array.from({ length: ROWS }, (_, i) => {
    const bit = bitFor(i);
    const at = i ? settle(WORDS, bit) : setting(first);
    const passed = asked.filter((w) => right(w, at, bit));
    const row = { at, asked, passed };
    asked = passed;
    return row;
  });
}
