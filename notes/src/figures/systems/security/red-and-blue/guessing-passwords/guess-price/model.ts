// How long graphics cards take to try half of all possible passwords, and what
// one login costs the server. The server's prices are measured
// (guessing-passwords-experiments/prices.py), a card's speeds are the round
// numbers explained in the note, and the rest is multiplication.

import prices from "./prices.json" with { type: "json" };

export type Way = keyof typeof prices;
export const WAYS: { id: Way; name: string }[] = [
  { id: "sha256", name: "SHA-256, once" },
  { id: "argon2id", name: "Argon2id" },
  { id: "scrypt", name: "scrypt" },
  { id: "pbkdf2", name: "PBKDF2" },
];

/** Guesses a second on one graphics card: a plain hash, and any of the slow three at their lowest settings. */
export const FAST = 1e10;
export const SLOW = 1e4;
export const rate = (way: Way): number => (way === "sha256" ? FAST : SLOW);

export interface Choice { id: string; name: string; many: number }
export const CHOICES: Choice[] = [
  { id: "common", name: "one of the 10,000 commonest", many: 10_000 },
  { id: "pin", name: "six digits", many: 1e6 },
  { id: "words4", name: "four random words", many: 7776 ** 4 },
  { id: "chars8", name: "eight random characters", many: 94 ** 8 },
  { id: "words6", name: "six random words", many: 7776 ** 6 },
  { id: "chars16", name: "sixteen random characters", many: 94 ** 16 },
];

export const YEAR = 365.25 * 86400;
/** The wrong tries in a row after which NIST wants an account closed to guesses. */
export const TRIES = 100;
/** Most cards that the figure goes to, as a power of ten. */
export const MOST = 4;

/** What one check costs the server: seconds on one core of ours, and bytes of memory. */
export const price = (way: Way): { seconds: number; memory: number } => prices[way];

/** Seconds until so many cards have tried half of all possibilities. */
export const half = (way: Way, many: number, cards: number): number => many / 2 / rate(way) / cards;

// The axis: powers of ten of seconds, from a tenth of a microsecond.
const FROM = -7;
const TO = 20;
/** Place on the axis from 0 to 1, and which end it lies beyond, if any. */
export function place(seconds: number): { at: number; off: "" | "left" | "right" } {
  const x = (Math.log10(seconds) - FROM) / (TO - FROM);
  return x < 0 ? { at: 0, off: "left" } : x > 1 ? { at: 1, off: "right" } : { at: x, off: "" };
}

const two = (n: number): string => (n < 10 ? String(+n.toPrecision(2)) : Math.round(+n.toPrecision(2)).toLocaleString("en-US"));
const some = (n: number, unit: string): string => `${two(n)} ${unit}${two(n) === "1" ? "" : "s"}`;

/** A length of time to two digits. Beyond a thousand trillion years, a power of ten. */
export function time(s: number): string {
  if (s < 1e-3) return "under 1 ms";
  if (s < 1) return some(s * 1e3, "millisecond");
  if (s < 60) return some(s, "second");
  if (s < 3600) return some(s / 60, "minute");
  if (s < 86400) return some(s / 3600, "hour");
  if (s < YEAR) return some(s / 86400, "day");
  const y = s / YEAR;
  if (y < 1e6) return some(y, "year");
  for (const [size, word] of [[1e6, "million"], [1e9, "billion"], [1e12, "trillion"]] as const) if (y < size * 1000) return `${two(y / size)} ${word} years`;
  return `10^${Math.round(Math.log10(y))} years`;
}

export function bytes(b: number): string {
  let i = 0;
  while (b >= 1024 && i < 5) {
    b /= 1024;
    i++;
  }
  return `${b < 10 ? two(b) : Math.round(b).toLocaleString("en-US")} ${["bytes", "KiB", "MiB", "GiB", "TiB", "PiB"][i]}`;
}

/** Seconds of one check, short enough for a button. */
export const cost = (s: number): string => (s < 1e-3 ? `${+(s * 1e6).toPrecision(2)} µs` : `${+(s * 1e3).toPrecision(2)} ms`);

export const cardsWords = (power: number): string => ["1 graphics card", "10 graphics cards", "100 graphics cards", "1,000 graphics cards", "10,000 graphics cards"][power];

/** The chance that the allowed tries at a login page meet the password: 1 in this many. */
export const oneIn = (many: number): string => {
  const n = many / TRIES;
  if (n < 1e6) return n.toLocaleString("en-US");
  for (const [size, word] of [[1e6, "million"], [1e9, "billion"], [1e12, "trillion"]] as const) if (n < size * 1000) return `${two(n / size)} ${word}`;
  return `10^${Math.round(Math.log10(n))}`;
};
