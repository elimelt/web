// The fractional parts of 0, a, 2a, ... on a strip from 0 to 1, one key at a time.

export const GOLDEN = (Math.sqrt(5) - 1) / 2;
export const PI = Math.PI - 3;

export interface Gap {
  from: number;
  length: number;
  /** As long as any gap of its row. */
  longest: boolean;
}
export interface Row {
  /** The key added last, and where it fell. */
  key: number;
  at: number;
  gaps: Gap[];
}

const EPS = 1e-9;

/** One row for every key from 0 to `last`: the gaps once that key is in. */
export function rows(a: number, last: number): Row[] {
  const points = [0];
  const out: Row[] = [];
  for (let key = 0; key <= last; key++) {
    const at = (key * a) % 1;
    if (key) points.push(at);
    const sorted = [...points].sort((x, y) => x - y);
    const gaps = sorted.map((from, i) => ({ from, length: (sorted[i + 1] ?? 1) - from }));
    const most = Math.max(...gaps.map((g) => g.length));
    out.push({ key, at, gaps: gaps.map((g) => ({ ...g, longest: g.length > most - EPS })) });
  }
  return out;
}
