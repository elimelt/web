// Which leaf pages of a B-tree a batch of updates changes. The tree is the one
// SQLite built in the experiments: a million 116-byte records in 33,012
// leaves of 4 KiB. The keys are drawn from a seeded generator.

export const RECORDS = 1_000_000;
export const LEAVES = 33_012;
export const RECORD = 116;
/** A changed page goes to the log with a 24-byte frame header, then to the table. */
export const PER_PAGE = 24 + 4096 + 4096;
export const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000];

export type Keys = "scattered" | "together";

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const leafOf = (record: number): number => Math.floor((record * LEAVES) / RECORDS);

/** The leaves that n updates change, in key order. */
export function touched(n: number, keys: Keys): number[] {
  const hit = new Set<number>();
  const r = mulberry32(7);
  const start = 420_000;
  for (let i = 0; i < n; i++) hit.add(leafOf(keys === "together" ? start + i : Math.floor(r() * RECORDS)));
  return [...hit].sort((a, b) => a - b);
}

export interface Cost {
  records: number;
  pages: number;
  /** Bytes of records changed. */
  changed: number;
  /** Bytes written to the log and the table. */
  written: number;
  /** written / changed */
  ratio: number;
}

export function cost(records: number, pages: number): Cost {
  const changed = records * RECORD;
  const written = pages * PER_PAGE;
  return { records, pages, changed, written, ratio: written / changed };
}
