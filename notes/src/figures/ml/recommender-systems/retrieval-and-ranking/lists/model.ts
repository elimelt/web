// One reader's best 300 books by a full scan, and the lists they are filed in.
// lists.json comes from export_figures.py. Books in opened lists are scored
// exactly, so the index returns the first hundred of them in full-scan order.

export interface Reader {
  /** For the books in full-scan order: when the index would open their list, from 1. */
  opened: number[];
  /** Unseen books in the first 1, 2, 4, ... lists. */
  scored: number[];
  next: string;
  /** Full-scan place of the next book, from 1, and when its list is opened. */
  place: number;
  home: number;
}

export const STEPS = [1, 2, 4, 8, 16, 32, 64, 100];
export const K = 100;

export interface Result {
  /** 0-based full-scan places among the first 300. */
  returned: number[];
  found: number;
  /** Returned books from beyond place 300. */
  deeper: number;
  next: boolean;
}

export function search(r: Reader, step: number): Result {
  const p = STEPS[step];
  const returned: number[] = [];
  for (let i = 0; i < r.opened.length && returned.length < K; i++) if (r.opened[i] <= p) returned.push(i);
  return {
    returned,
    found: returned.filter((i) => i < K).length,
    deeper: Math.min(K, r.scored[step]) - returned.length,
    next: returned.includes(r.place - 1),
  };
}
