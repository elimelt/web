// Eleven data bits in sixteen numbered places. Places 1, 2, 4 and 8 hold
// check bits, set so that the numbers of the places holding a 1 XOR to zero.
// Place 0 is spare, or holds a parity bit over the other fifteen.

export type Word = number[];

export const CHECKS = [1, 2, 4, 8];
export const DATA = Array.from({ length: 16 }, (_, i) => i).filter((i) => i & (i - 1));
export const VALUE = 1950;

/** XOR of the numbers of the places that hold a 1. Place 0 can't affect it. */
export const syndrome = (w: Word): number => w.reduce((s, bit, place) => (bit ? s ^ place : s), 0);
export const ones = (w: Word): number => w.reduce((a, b) => a + b, 0);

export function protect(value: number, parity: boolean): Word {
  const w: Word = Array(16).fill(0);
  DATA.forEach((place, i) => (w[place] = (value >> (DATA.length - 1 - i)) & 1));
  const s = syndrome(w);
  for (const p of CHECKS) if (s & p) w[p] = 1;
  if (parity) w[0] = ones(w) & 1;
  return w;
}

export const read = (w: Word): number => DATA.reduce((v, place) => (v << 1) | w[place], 0);

/** Whether the group of check p (every place whose number contains p) holds an even count of ones. */
export const holds = (w: Word, p: number): boolean => w.reduce((c, bit, place) => c + (place & p ? bit : 0), 0) % 2 === 0;

export interface Received {
  sent: Word;
  word: Word;
  syndrome: number;
  /** The place the receiver flips, or null. */
  repair: number | null;
  /** Parity in use, an even count and a syndrome: two flips, nothing to repair safely. */
  refused: boolean;
  after: Word;
}

export function receive(flips: Set<number>, parity: boolean): Received {
  const sent = protect(VALUE, parity);
  const word = sent.map((b, i) => (flips.has(i) && (parity || i) ? b ^ 1 : b));
  const s = syndrome(word);
  const odd = ones(word) % 2 === 1;
  const refused = parity && !odd && s !== 0;
  const repair = parity ? (odd ? s : null) : s || null;
  const after = word.map((b, i) => (i === repair ? b ^ 1 : b));
  return { sent, word, syndrome: s, repair, refused, after };
}

export const state = (name: string): { flips: Set<number>; parity: boolean } => {
  const [list, mode] = name.split("/");
  return { flips: new Set(list ? list.split(",").map(Number) : []), parity: mode === "parity" };
};
