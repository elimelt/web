// A walk over the 26! keys of a substitution cipher. A key says, for each letter of the cipher
// text, which letter it stands for. Its score is the log of the chance that a chain of letters
// with the pair counts of Moby-Dick writes the decoded text. Symbols are 0 for a gap between
// words and 1 to 26 for the letters.

import { PAIRS } from "./pairs.ts";

export const SYMBOLS = 27;

/** Log chance of each symbol after each other one, with one added to every count. */
export const LOG: Float64Array = (() => {
  const log = new Float64Array(SYMBOLS * SYMBOLS);
  for (let a = 0; a < SYMBOLS; a++) {
    const row = PAIRS.slice(a * SYMBOLS, (a + 1) * SYMBOLS);
    const sum = row.reduce((s, c) => s + c + 1, 0);
    row.forEach((c, b) => (log[a * SYMBOLS + b] = Math.log((c + 1) / sum)));
  }
  return log;
})();

export type Key = Uint8Array;

/** Lower-case letters and single gaps, which is all the model knows. */
export const clean = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();

export const symbols = (text: string): Uint8Array => Uint8Array.from(text, (c) => (c === " " ? 0 : c.charCodeAt(0) - 96));
export const letters = (values: Iterable<number>): string => Array.from(values, (v) => (v === 0 ? " " : String.fromCharCode(96 + v))).join("");
export const apply = (key: Key, text: Uint8Array): Uint8Array => text.map((s) => key[s]);

export function invert(key: Key): Key {
  const back = new Uint8Array(SYMBOLS);
  key.forEach((to, from) => (back[to] = from));
  return back;
}

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomKey(next: () => number): Key {
  const key = Uint8Array.from({ length: SYMBOLS }, (_, i) => i);
  for (let i = SYMBOLS - 1; i > 1; i--) {
    const j = 1 + Math.floor(next() * i);
    [key[i], key[j]] = [key[j], key[i]];
  }
  return key;
}

/** How often each symbol follows each other one, with a gap at both ends. */
export function pairs(text: Uint8Array): Uint16Array {
  const counts = new Uint16Array(SYMBOLS * SYMBOLS);
  let last = 0;
  for (const s of text) {
    counts[last * SYMBOLS + s]++;
    last = s;
  }
  counts[last * SYMBOLS]++;
  return counts;
}

export function score(counts: Uint16Array, key: Key): number {
  let sum = 0;
  for (let a = 0; a < SYMBOLS; a++) for (let b = 0; b < SYMBOLS; b++) sum += counts[a * SYMBOLS + b] * LOG[key[a] * SYMBOLS + key[b]];
  return sum;
}

/** What swapping the meanings of cipher letters a and b adds to the score. */
export function change(counts: Uint16Array, key: Key, a: number, b: number): number {
  const ka = key[a] * SYMBOLS;
  const kb = key[b] * SYMBOLS;
  let sum = 0;
  for (let s = 0; s < SYMBOLS; s++) {
    if (s === a || s === b) continue;
    const ks = key[s];
    const d = LOG[kb + ks] - LOG[ka + ks];
    const e = LOG[ks * SYMBOLS + key[b]] - LOG[ks * SYMBOLS + key[a]];
    sum += (counts[a * SYMBOLS + s] - counts[b * SYMBOLS + s]) * d + (counts[s * SYMBOLS + a] - counts[s * SYMBOLS + b]) * e;
  }
  const same = LOG[kb + key[b]] - LOG[ka + key[a]];
  const cross = LOG[kb + key[a]] - LOG[ka + key[b]];
  return sum + (counts[a * SYMBOLS + a] - counts[b * SYMBOLS + b]) * same + (counts[a * SYMBOLS + b] - counts[b * SYMBOLS + a]) * cross;
}

export interface Try {
  a: number;
  b: number;
  /** Score of the proposed key less that of the current one. */
  change: number;
  taken: boolean;
}

export interface Walk {
  counts: Uint16Array;
  key: Key;
  score: number;
  tries: number;
  next: () => number;
  /** Take only better keys. */
  climb: boolean;
  /** Power that the odds are raised to: 1 is the posterior. */
  power: number;
}

export function start(text: Uint8Array, key: Key, next: () => number, climb = false): Walk {
  const counts = pairs(text);
  return { counts, key: key.slice(), score: score(counts, key), tries: 0, next, climb, power: 1 };
}

export function step(w: Walk): Try {
  const a = 1 + Math.floor(w.next() * 26);
  const b = 1 + Math.floor(w.next() * 26);
  const d = a === b ? 0 : change(w.counts, w.key, a, b);
  const u = w.next();
  const taken = a !== b && (w.climb ? d > 0 : d >= 0 || u < Math.exp(w.power * d));
  if (taken) {
    [w.key[a], w.key[b]] = [w.key[b], w.key[a]];
    w.score += d;
  }
  w.tries++;
  return { a, b, change: d, taken };
}

/** The passage in the figure: Darwin, The Voyage of the Beagle (Project Gutenberg eBook 944), chapter 17. */
export const PASSAGE =
  "seeing every height crowned with its crater and the boundaries of most of the lava streams still distinct we are led to believe that within a period geologically recent the unbroken ocean was here spread out hence both in space and time we seem to be brought somewhat near to that great fact that mystery of mysteries the first appearance of new beings on this earth";
/** A run of the figure ends here. */
export const LAST = 10_000;
/** The curve keeps one point in this many tries. */
export const EVERY = 10;

/** One run on an enciphered text, with what the program can't know: the right key and its score. */
export interface Run {
  cipher: Uint8Array;
  right: Key;
  goal: number;
  walk: Walk;
  better: number;
  /** Swaps of two letters that don't occur in the text. They change nothing and are always taken by a walk. */
  same: number;
  worse: number;
  last: Try | null;
  /** Score per symbol, every ten tries. */
  curve: number[];
}

export function begin(plain: string, seed: number, climb: boolean): Run {
  const text = symbols(plain);
  const enciphering = randomKey(random(312));
  const cipher = apply(enciphering, text);
  const right = invert(enciphering);
  const next = random(seed);
  const walk = start(cipher, randomKey(next), next, climb);
  return { cipher, right, goal: score(walk.counts, right), walk, better: 0, same: 0, worse: 0, last: null, curve: [walk.score / (cipher.length + 1)] };
}

/** The share of the text's letters that the current key reads right. */
export function readRight(run: Run): number {
  let all = 0;
  let good = 0;
  for (const s of run.cipher) {
    if (s === 0) continue;
    all++;
    if (run.walk.key[s] === run.right[s]) good++;
  }
  return good / all;
}

/** Makes that many more tries, or fewer if the run ends or `until` says so. */
export function advance(run: Run, tries: number, until?: (run: Run) => boolean): void {
  const { walk } = run;
  for (let i = 0; i < tries && walk.tries < LAST; i++) {
    if (until?.(run)) return;
    const t = step(walk);
    run.last = t;
    if (t.taken) {
      if (t.change < 0) run.worse++;
      else if (t.change > 0) run.better++;
      else run.same++;
    }
    if (walk.tries % EVERY === 0) run.curve.push(walk.score / (run.cipher.length + 1));
  }
}
