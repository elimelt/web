// A random walk over an array that is spread evenly over 256 banks, seen from
// one of the banks. A row holds 4 KB, so there is a row here for every
// megabyte of the array. The bank keeps its last row open.
export const BANKS = 256;
export const ROW_BYTES = 4096;
export const LARGEST = 12;
/** Up to 2^4 MB the array fits in a 24 MB L3; the next size doesn't. */
export const CACHED = 4;

/** `size` is a power of two, in MB. */
export const rows = (size: number): number => (2 ** size * 2 ** 20) / (BANKS * ROW_BYTES);

export interface Bank { size: number; open: number; next: number; loads: number; hits: number; seed: number }

/** mulberry32: the same numbers on every machine. */
function draw(b: Bank): number {
  b.seed = (b.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(b.seed ^ (b.seed >>> 15), 1 | b.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * rows(b.size));
}

export function bank(size: number, seed = 8): Bank {
  const b = { size, open: 0, next: 0, loads: 0, hits: 0, seed };
  b.open = draw(b);
  b.next = draw(b);
  return b;
}

export function send(b: Bank, count: number): void {
  for (let k = 0; k < count; k++) {
    if (b.next === b.open) b.hits++;
    b.open = b.next;
    b.next = draw(b);
    b.loads++;
  }
}
