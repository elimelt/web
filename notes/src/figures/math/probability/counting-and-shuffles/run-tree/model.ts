// Three cards in places 1, 2, 3. Step i swaps the card in place i with the
// card in a place picked from sets[i - 1]. A run is one pick for each step.

export type Sets = [number[], number[], number[]];

export const ORDERS = ["123", "132", "213", "231", "312", "321"];
export const START: Sets = [[1, 2, 3], [1, 2, 3], [1, 2, 3]];

export interface Run {
  picks: number[];
  /** The order before the first step and after each one. */
  states: string[];
}

export function swap(order: string, i: number, j: number): string {
  const a = [...order];
  [a[i - 1], a[j - 1]] = [a[j - 1], a[i - 1]];
  return a.join("");
}

export function runs(sets: Sets): Run[] {
  let list: Run[] = [{ picks: [], states: ["123"] }];
  sets.forEach((set, k) => {
    list = list.flatMap(({ picks, states }) => set.map((j) => ({ picks: [...picks, j], states: [...states, swap(states[k], k + 1, j)] })));
  });
  return list;
}

export interface Tally {
  total: number;
  /** Runs that end in each order, in the order of ORDERS. */
  counts: number[];
  /** What each order would get if the runs were shared equally. */
  share: number;
  fair: boolean;
}

export function tally(sets: Sets): Tally {
  const list = runs(sets);
  const counts = ORDERS.map((o) => list.filter((r) => r.states[3] === o).length);
  const share = list.length / 6;
  return { total: list.length, counts, share, fair: counts.every((c) => c === share) };
}

/** "123 23 3" as sets, or null if it isn't three nonempty sets of places. */
export function parse(text: string): Sets | null {
  const parts = text.trim().split(/\s+/);
  if (parts.length !== 3 || !parts.every((p) => /^1?2?3?$/.test(p) && p)) return null;
  return parts.map((p) => [...p].map(Number)) as Sets;
}
