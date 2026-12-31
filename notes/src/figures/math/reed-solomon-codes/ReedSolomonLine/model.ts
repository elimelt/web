// A Reed-Solomon code with n = 6 and k = 2 modulo 7. A codeword is the values
// of a line c + d x at x = 0 to 5, and the data are its values at 0 and 1.

export const Q = 7;
export const N = 6;
export const K = 2;

export type Line = [number, number];
/** One value per place, or null where the symbol was erased. */
export type Word = (number | null)[];

export const at = ([c, d]: Line, x: number): number => (c + d * x) % Q;
export const word = (l: Line): number[] => Array.from({ length: N }, (_, x) => at(l, x));

export const LINES: Line[] = Array.from({ length: Q * Q }, (_, i) => [Math.floor(i / Q), i % Q]);
export const SENT: Line = [3, 2];

/** At how many places the line has the received value. */
export const agreement = (l: Line, w: Word): number => w.reduce<number>((n, y, x) => n + (y === at(l, x) ? 1 : 0), 0);

export interface Received {
  errors: number;
  erasures: number;
  /** For each count of symbols from 0 to N, the lines through exactly that many. */
  through: Line[][];
  /** The symbols a line has to go through before the receiver accepts it. */
  needed: number;
  /** The accepted line, or null. */
  found: Line | null;
}

export function receive(w: Word): Received {
  const sent = word(SENT);
  const erasures = w.filter((y) => y === null).length;
  const errors = w.filter((y, x) => y !== null && y !== sent[x]).length;
  const through: Line[][] = Array.from({ length: N + 1 }, () => []);
  for (const l of LINES) through[agreement(l, w)].push(l);
  // With t errors among the m symbols that arrived, 2t + erasures may be at
  // most N - K, so an accepted line goes through at least (m + K) / 2 of them.
  const needed = Math.ceil((N - erasures + K) / 2);
  const found = LINES.find((l) => agreement(l, w) >= needed) ?? null;
  return { errors, erasures, through, needed, found };
}

export const same = (a: Line, b: Line): boolean => a[0] === b[0] && a[1] === b[1];

/** "3 5 - 2 4 6": the received values, with a dash for an erased one. */
export const parse = (s: string): Word => s.trim().split(/\s+/).map((v) => (v === "-" ? null : Number(v)));
