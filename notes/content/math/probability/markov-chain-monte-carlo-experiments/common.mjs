// What the three programs behind the note share. The walk is the one in the figure's model.ts, which its tests check.
// The text is Project Gutenberg eBook 944, Darwin's Voyage of the Beagle. The pair counts are from Moby-Dick.

import { readFileSync } from "node:fs";
export const model = await import(new URL("../../../../src/figures/math/probability/markov-chain-monte-carlo/decoder/model.ts", import.meta.url));
const { SYMBOLS, clean } = model;

export function beagle(path) {
  const raw = readFileSync(path, "latin1");
  const from = raw.indexOf("\n", raw.indexOf("*** START OF THIS"));
  return clean(raw.slice(from, raw.indexOf("*** END OF THIS")));
}
/** Every text is left unenciphered: from a random key, a walk does the same whichever cipher was used. */
export const RIGHT = Uint8Array.from({ length: SYMBOLS }, (_, i) => i);
export const say = (...line) => console.log(...line);
export const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
export const variance = (list) => { const m = mean(list); return list.reduce((s, x) => s + (x - m) ** 2, 0) / (list.length - 1); };
export const pct = (x) => `${(100 * x).toFixed(1)}%`;

/** Whole words from a random place, with at least this many letters. */
export function passage(book, count, next) {
  let i = book.indexOf(" ", Math.floor(next() * (book.length - 3 * count))) + 1;
  const first = i;
  for (let seen = 0; seen < count || book[i] !== " "; i++) if (book[i] !== " ") seen++;
  return book.slice(first, i);
}
/** Share of the text's letters that a key reads right. */
export function readRight(text, key) {
  let all = 0, good = 0;
  for (const s of text) if (s) { all++; good += key[s] === s; }
  return good / all;
}
