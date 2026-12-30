// Shannon's guessing game (1951): guess the next letter until it is right,
// write down how many guesses it took, and bound the entropy of the text
// by the statistics of those counts. No DOM here.

export const SYMBOLS = " abcdefghijklmnopqrstuvwxyz";
/** Below this many letters the bounds say nothing worth reading. */
export const ENOUGH = 10;

export interface Sentence {
  given: string;
  hidden: string;
  /** The counting program's guesses for each letter of given + hidden. */
  program: number[];
}

export interface Game {
  sentence: number;
  /** Letters of the hidden part found so far. */
  found: number;
  /** Letters tried at the current place, without the right one. */
  tried: string[];
  /** The reader's guess count for each letter found, per sentence; null where the letter was shown instead. */
  counts: (number | null)[][];
}

export const start = (): Game => ({ sentence: 0, found: 0, tried: [], counts: [[]] });

export const over = (g: Game, all: Sentence[]): boolean => g.found >= all[g.sentence].hidden.length;

export type Outcome = "right" | "wrong" | "ignored";

export function guess(g: Game, all: Sentence[], letter: string): [Game, Outcome] {
  if (over(g, all) || letter.length !== 1 || !SYMBOLS.includes(letter) || g.tried.includes(letter)) return [g, "ignored"];
  if (letter !== all[g.sentence].hidden[g.found]) return [{ ...g, tried: [...g.tried, letter] }, "wrong"];
  const counts = g.counts.map((c, i) => (i === g.sentence ? [...c, g.tried.length + 1] : c));
  return [{ ...g, found: g.found + 1, tried: [], counts }, "right"];
}

/** Shows the rest of the sentence. The letters shown this way are not counted. */
export function reveal(g: Game, all: Sentence[]): Game {
  const left = all[g.sentence].hidden.length - g.found;
  const counts = g.counts.map((c, i) => (i === g.sentence ? [...c, ...Array<null>(left).fill(null)] : c));
  return { ...g, found: g.found + left, tried: [], counts };
}

export function next(g: Game, all: Sentence[]): Game {
  if (g.sentence + 1 >= all.length) return start();
  return { sentence: g.sentence + 1, found: 0, tried: [], counts: [...g.counts, []] };
}

export interface Tally {
  letters: number;
  guesses: number;
  bounds: [number, number] | null;
}

const tally = (counts: number[]): Tally => ({
  letters: counts.length,
  guesses: counts.reduce((a, b) => a + b, 0),
  bounds: counts.length >= ENOUGH ? bounds(histogram(counts)) : null,
});

/** The reader over the letters found by guessing, and the program over every hidden letter now on show. */
export function score(g: Game, all: Sentence[]): { you: Tally; program: Tally; yours: number[] } {
  const you: number[] = [], program: number[] = [];
  g.counts.forEach((c, s) =>
    c.forEach((n, i) => {
      if (n !== null) you.push(n);
      program.push(all[s].program[all[s].given.length + i]);
    }),
  );
  return { you: tally(you), program: tally(program), yours: you };
}

export function histogram(counts: number[]): number[] {
  const h = Array<number>(SYMBOLS.length).fill(0);
  for (const c of counts) h[c - 1]++;
  return h;
}

/**
 * The nearest shares that never rise from one guess to the next (pool adjacent
 * violators). Someone who always names the likeliest letter left is never right
 * more often at a later guess; in a short game chance breaks that order.
 */
export function falling(h: number[]): number[] {
  const n = h.reduce((a, b) => a + b, 0);
  const pools: { sum: number; size: number }[] = [];
  for (const x of h) {
    pools.push({ sum: x / n, size: 1 });
    while (pools.length > 1) {
      const b = pools[pools.length - 1], a = pools[pools.length - 2];
      if (a.sum / a.size >= b.sum / b.size) break;
      pools.splice(-2, 2, { sum: a.sum + b.sum, size: a.size + b.size });
    }
  }
  return pools.flatMap((p) => Array<number>(p.size).fill(p.sum / p.size));
}

/** Shannon's (17): sum of i (q_i - q_{i+1}) log2 i  <=  F  <=  sum of q_i log2(1/q_i). */
export function bounds(h: number[]): [number, number] {
  const q = falling(h);
  let low = 0, high = 0;
  q.forEach((x, k) => {
    const i = k + 1;
    low += i * (x - (q[i] ?? 0)) * Math.log2(i);
    if (x > 0) high += x * Math.log2(1 / x);
  });
  return [low, high];
}
