// Where the blocks of one column of an N x N matrix of doubles land in the
// L1: 64 sets of 12 places, 64-byte blocks, first row at the start of a page.

export const SETS = 64;
export const WAYS = 12;

/** How many of the column's blocks each set is asked to hold. */
export function occupancy(n: number): number[] {
  const sets = new Array<number>(SETS).fill(0);
  for (let row = 0; row < n; row++) sets[Math.floor((row * n * 8) / 64) % SETS]++;
  return sets;
}

export interface Column { row: number; blocks: number; sets: number; most: number; least: number }

/** Row length in blocks, and how the column spreads. n is at least 8, so no two rows share a block. */
export function column(n: number): Column {
  const used = occupancy(n).filter((k) => k > 0);
  return { row: n / 8, blocks: n, sets: used.length, most: Math.max(...used), least: Math.min(...used) };
}

/** Misses per element of the whole transpose, by replaying it through an LRU cache. */
export function missesPerElement(n: number): number {
  const sets = Array.from({ length: SETS }, () => [] as number[]);
  const bytes = Math.ceil((n * n * 8) / 4096) * 4096;
  const src = 2 ** 24, dst = src + bytes + 4096;
  let misses = 0;
  const touch = (address: number) => {
    const block = Math.floor(address / 64);
    const set = sets[block % SETS];
    const at = set.indexOf(block);
    if (at >= 0) set.splice(at, 1);
    else {
      misses++;
      if (set.length === WAYS) set.shift();
    }
    set.push(block);
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      touch(src + (i * n + j) * 8);
      touch(dst + (j * n + i) * 8);
    }
  return misses / (n * n);
}
