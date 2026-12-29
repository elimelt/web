// Dealing the 64 tokens of a sequence to four GPUs. A token's work is the
// number of tokens it looks at: itself and those before it in its document.

export const S = 64;
export const N = 4;
export const SLICE = 8;
export const GPUS = ["A", "B", "C", "D"];
export const QUARTERS = "AABBCCDD";
export const FAIR = "ABCDDCBA";

export type Deal = "quarters" | "ends" | "docs" | "cards";

/** Tokens dealt to one GPU that stand next to each other in one document. */
export interface Run {
  gpu: number;
  from: number;
  to: number;
  /** Where their document begins. */
  doc: number;
  pairs: number;
}

export interface Outcome {
  runs: Run[];
  /** Pairs each GPU computes. */
  work: number[];
  /** An equal share of the pairs. */
  share: number;
  /** The GPU with the most, and its work over an equal share. */
  busiest: number;
  slowdown: number;
}

export const ownersOf = (slices: string): number[] => Array.from({ length: S }, (_, p) => GPUS.indexOf(slices[Math.floor(p / SLICE)]));

/** Eight equal pieces of [from, to), first with last. */
const ends = (from: number, to: number): number[] =>
  Array.from({ length: to - from }, (_, i) => {
    const piece = Math.floor((i * 2 * N) / (to - from));
    return Math.min(piece, 2 * N - 1 - piece);
  });

export function dealt(kind: Deal, boundary: number): number[] {
  if (kind === "quarters") return ownersOf(QUARTERS);
  if (kind === "ends") return ownersOf(FAIR);
  if (kind === "cards") return Array.from({ length: S }, (_, p) => p % N);
  return [...ends(0, boundary), ...ends(boundary, S)];
}

export function outcome(owners: number[], boundary = S, kind?: Deal): Outcome {
  const runs: Run[] = [];
  const work = GPUS.map(() => 0);
  owners.forEach((gpu, p) => {
    const doc = p < boundary ? 0 : boundary;
    const pairs = p - doc + 1;
    const last = runs.at(-1);
    // Two slices of the same GPU side by side stay two in the drawing. Dealt by
    // document, that happens in the middle of each.
    const starts = kind === "docs" ? 2 * (p - doc) === (p < boundary ? boundary : S) - doc : p % SLICE === 0;
    if (last && last.gpu === gpu && last.doc === doc && !starts) {
      last.to = p + 1;
      last.pairs += pairs;
    } else runs.push({ gpu, from: p, to: p + 1, doc, pairs });
    work[gpu] += pairs;
  });
  const share = work.reduce((a, b) => a + b) / N;
  const most = Math.max(...work);
  return { runs, work, share, busiest: work.indexOf(most), slowdown: most / share };
}

/** Trades the GPUs of two slices. */
export function trade(slices: string, i: number, j: number): string {
  const s = [...slices];
  [s[i], s[j]] = [s[j], s[i]];
  return s.join("");
}
