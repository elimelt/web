// Breadth-first search on an open grid from its top left cell, with the mark
// made at one of three moments. Counts how often each cell leaves the queue.

export type Mark = "late" | "joining" | "skip";
export const SIZE = 6;

export interface Run {
  /** How often each cell leaves the queue. */
  left: number[];
  /** added[v] lists [u, times]: the neighbor u put v in the queue that often. */
  added: [number, number][][];
  total: number;
  peak: number;
}

export function neighbors(v: number, n: number): number[] {
  const row = Math.floor(v / n), col = v % n;
  const out: number[] = [];
  if (row > 0) out.push(v - n);
  if (col > 0) out.push(v - 1);
  if (col < n - 1) out.push(v + 1);
  if (row < n - 1) out.push(v + n);
  return out;
}

export function search(mark: Mark, n = SIZE): Run {
  const left = new Array<number>(n * n).fill(0);
  const added = left.map(() => new Map<number, number>());
  const seen = new Set<number>(mark === "joining" ? [0] : []);
  const queue = [0];
  let peak = 1;
  for (let head = 0; head < queue.length; head++) {
    peak = Math.max(peak, queue.length - head);
    const u = queue[head];
    left[u]++;
    if (mark === "skip" && seen.has(u)) continue;
    if (mark !== "joining") seen.add(u);
    for (const v of neighbors(u, n)) {
      if (seen.has(v)) continue;
      if (mark === "joining") seen.add(v);
      added[v].set(u, (added[v].get(u) ?? 0) + 1);
      queue.push(v);
    }
  }
  return { left, added: added.map((m) => [...m].sort((a, b) => a[0] - b[0])), total: queue.length, peak };
}
