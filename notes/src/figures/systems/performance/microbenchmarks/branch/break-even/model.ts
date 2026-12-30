// Three timings of one loop, in ns per element, and what follows from them.

export interface Timings {
  /** The branch when every guess is right. */
  right: number;
  /** The branch on shuffled data of which half passes: half the guesses are wrong. */
  half: number;
  mask: number;
}

export const RECORDED: Timings = { right: 0.85, half: 2.75, mask: 1.41 };

/** What one wrong guess adds. */
export const penalty = (t: Timings): number => (t.half - t.right) / 0.5;

/** Independent outcomes that pass with probability p: always guess the likelier one. */
export const fewestWrong = (p: number): number => Math.min(p, 1 - p);

export const branchTime = (t: Timings, wrong: number): number => t.right + penalty(t) * wrong;

export type Verdict = { kind: "between"; tie: number } | { kind: "mask" | "branch" | "flat" };

/** For which shares of wrong guesses the mask wins; `tie` is where the two cost the same. */
export function verdict(t: Timings): Verdict {
  if (t.half <= t.right) return { kind: "flat" };
  if (t.mask <= t.right) return { kind: "mask" };
  if (t.mask >= t.half) return { kind: "branch" };
  return { kind: "between", tie: (t.mask - t.right) / penalty(t) };
}

/** How often a 2-bit counter is wrong on independent outcomes, in the long run. */
export function counterWrong(p: number): number {
  if (p === 0 || p === 1) return 0;
  // Its four states have weights 1, r, r², r³.
  const r = p / (1 - p);
  const w = [1, r, r * r, r * r * r];
  const total = w[0] + w[1] + w[2] + w[3];
  return (p * (w[0] + w[1]) + (1 - p) * (w[2] + w[3])) / total;
}

/** The top of the scale: 3.5, or more when a timing needs it. */
export function scale(t: Timings): number {
  const need = Math.max(t.right, t.half, t.mask) * 1.12;
  for (let ten = 1; ; ten *= 10) for (const f of [1, 2, 5]) if (3.5 * f * ten >= need) return f * ten;
}
