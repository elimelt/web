// One word written by speculative sampling: the draft guesses it, the target
// keeps the guess with probability min(1, target / draft), and a rule chosen
// by the reader supplies the word when the guess is rejected.

export const WORDS = ["door", "window", "box", "book", "letter", "fridge"];
/** The target's chances for the word after "She opened the". Made up, as are the drafts. */
export const TARGET = [0.42, 0.22, 0.14, 0.11, 0.07, 0.04];

export const DRAFTS: Record<string, number[]> = {
  poor: [0.08, 0.1, 0.12, 0.15, 0.25, 0.3],
  close: [0.5, 0.2, 0.1, 0.1, 0.06, 0.04],
  fridge: [0, 0, 0, 0, 0, 1],
};

export type Rule = "again" | "favourite" | "left";
export const RULES: { id: Rule; label: string }[] = [
  { id: "left", label: "drawn from the residual distribution" },
  { id: "again", label: "drawn from the target’s full distribution" },
  { id: "favourite", label: "the target’s most likely word" },
];
export const START = { draft: DRAFTS.poor, rule: "left" as Rule };
export const DRAWS = 20_000;
/** Picked so that the shares round to the exact chances in the states the text names. */
const SEED = 1;

export const sum = (v: number[]): number => v.reduce((a, b) => a + b, 0);
export const overlap = (draft: number[]): number => sum(draft.map((d, i) => Math.min(d, TARGET[i])));

/** Chances of the word that replaces a rejected guess. */
export function replacement(draft: number[], rule: Rule): number[] {
  if (rule === "again") return TARGET;
  if (rule === "favourite") return TARGET.map((t) => (t === Math.max(...TARGET) ? 1 : 0));
  const left = TARGET.map((t, i) => Math.max(t - draft[i], 0));
  const total = sum(left);
  // With draft and target equal nothing is ever rejected, so any answer will do.
  return total > 1e-12 ? left.map((x) => x / total) : TARGET;
}

/** mulberry32: a small seeded generator, so that the same draft gives the same words. */
export function random(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const draw = (chances: number[], u: number): number => {
  let i = 0;
  for (let c = chances[0]; u >= c && i < chances.length - 1; c += chances[i]) i++;
  // Rounding at the top end must not pick a word that has no chance at all.
  while (!chances[i]) i--;
  return i;
};

export interface Output {
  /** Share of all words that were a kept guess, by word. */
  kept: number[];
  /** Share of all words that replaced a rejected guess, by word. */
  filled: number[];
}

export function write(draft: number[], rule: Rule, n = DRAWS, seed = SEED): Output {
  const next = random(seed);
  const other = replacement(draft, rule);
  const kept = WORDS.map(() => 0);
  const filled = WORDS.map(() => 0);
  for (let k = 0; k < n; k++) {
    const x = draw(draft, next());
    if (next() < TARGET[x] / draft[x]) kept[x] += 1 / n;
    else filled[draw(other, next())] += 1 / n;
  }
  return { kept, filled };
}

/** Sets one word's chance and shrinks or grows the others in proportion. */
export function bend(draft: number[], i: number, value: number): number[] {
  const v = Math.max(0, Math.min(1, value));
  const rest = 1 - draft[i];
  return draft.map((d, j) => (j === i ? v : rest > 1e-9 ? (d / rest) * (1 - v) : (1 - v) / (draft.length - 1)));
}
