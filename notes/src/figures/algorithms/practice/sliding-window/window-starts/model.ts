// Numbers read so far, and what each possible start is still good for when the
// shortest window with a sum of at least K is wanted. No DOM here.

export const K = 7;
export const NUMBERS = [3, -2, 3, -2, 5];

export type Verdict =
  /** Every window it can still make is at least as long as one already found. */
  | { kind: "used"; length: number }
  /** Start `by` comes later and its P is no higher. */
  | { kind: "beaten"; by: number }
  /** With `next` as the next number, only this start gives the shortest window. */
  | { kind: "needed"; next: number; length: number };

export function sums(numbers: number[]): number[] {
  const P = [0];
  for (const x of numbers) P.push(P.at(-1)! + x);
  return P;
}

/** Length of the shortest window with sum >= k, by trying them all; `without` is a start left out. */
export function shortest(numbers: number[], k: number, without = -1): number {
  const P = sums(numbers);
  let best = Infinity;
  for (let i = 0; i < P.length; i++) {
    for (let j = i + 1; j < P.length; j++) if (i !== without && P[j] - P[i] >= k) best = Math.min(best, j - i);
  }
  return best;
}

export function verdicts(numbers: number[], k: number): Verdict[] {
  const P = sums(numbers);
  const found = shortest(numbers, k);
  const last = numbers.length;
  return P.map((p, i) => {
    const by = P.findIndex((q, j) => j > i && q <= p);
    if (by > 0) return { kind: "beaten", by };
    const length = last + 1 - i;
    return length >= found ? { kind: "used", length: found } : { kind: "needed", next: p + k - P[last], length };
  });
}
