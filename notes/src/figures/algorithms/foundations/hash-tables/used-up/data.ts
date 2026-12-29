// A table of 2^20 slots kept half full while a random key is erased, leaving
// a mark, and a new one written, over and over. Means of three seeds, from
// hash-tables-experiments/churn-tombstones.csv.

export interface Round {
  /** Replacements so far, in table sizes. */
  rounds: number;
  /** Shares of the slots. */
  marks: number;
  blank: number;
  /** Slots read by a search for a key that isn't there. */
  miss: number;
}

export function rounds(csv: string): Round[] {
  const rows = csv.trim().split("\n").slice(1).map((l) => l.split(","));
  return [0, 1, 2, 3].map((r) => {
    const mine = rows.filter((c) => Number(c[4]) === r);
    const mean = (col: number) => mine.reduce((s, c) => s + Number(c[col]), 0) / mine.length;
    return { rounds: r, marks: mean(5), blank: 0.5 - mean(5), miss: mean(6) };
  });
}
