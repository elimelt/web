// The puzzle: eight letters are cells of one bit, a word's three letters are
// its cells, and a word is right when its letters add up to one bit of its hash.

export const LETTERS = [..."abgnortu"];
export const WORDS = ["bag", "gun", "oat", "rug", "rut", "ban"];
export type Setting = Record<string, 0 | 1>;

/** 32-bit FNV-1a. */
export function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h;
}

// Not the lowest bit: in FNV-1a that is only the xor of the letters' own lowest
// bits, which the puzzle could then store without looking at the words.
export const bitOf = (word: string): number => (fnv(word) >>> 24) & 1;

export const sum = (word: string, at: Setting): number => [...word].reduce((n, c) => n + at[c], 0);
export const right = (word: string, at: Setting, bit = bitOf): boolean => sum(word, at) % 2 === bit(word);

export const setting = (ones: string): Setting => Object.fromEntries(LETTERS.map((c) => [c, ones.includes(c) ? 1 : 0]));
export const ones = (at: Setting): string => LETTERS.filter((c) => at[c]).join("");

export function settings(words: string[], bit = bitOf): Setting[] {
  return Array.from({ length: 1 << LETTERS.length }, (_, i) => setting(LETTERS.filter((_, j) => (i >> j) & 1).join(""))).filter((at) => words.every((w) => right(w, at, bit)));
}

/** How many of the words use each letter. */
export const uses = (words: string[]): Record<string, number> => Object.fromEntries(LETTERS.map((c) => [c, words.filter((w) => w.includes(c)).length]));

/** Crosses out words with a letter of their own until none has one. Last crossed out comes first in `order`. */
export function peel(words: string[]): { order: { word: string; own: string }[]; stuck: string[] } {
  let left = [...words];
  const order: { word: string; own: string }[] = [];
  for (;;) {
    const n = uses(left);
    const own = [...LETTERS].filter((c) => n[c] === 1);
    if (!own.length) return { order, stuck: left };
    const word = left.find((w) => [...w].some((c) => own.includes(c)))!;
    order.unshift({ word, own: own.find((c) => word.includes(c))! });
    left = left.filter((w) => w !== word);
  }
}

/** Letters in the order in which peeling lets them be settled: each word's own letter comes after its other two. */
export function stairs(words: string[]): { word: string; own: string; letters: string[] }[] {
  const seen: string[] = [];
  return peel(words).order.map(({ word, own }) => {
    seen.push(...[...word].filter((c) => c !== own && !seen.includes(c)), own);
    return { word, own, letters: [...seen] };
  });
}

/** The rule of the page's program: free letters stay 0, and each word's own letter puts it right. */
export function settle(words: string[], bit = bitOf): Setting {
  const at = setting("");
  for (const { word, own } of peel(words).order) if (!right(word, at, bit)) at[own] = at[own] ? 0 : 1;
  return at;
}
