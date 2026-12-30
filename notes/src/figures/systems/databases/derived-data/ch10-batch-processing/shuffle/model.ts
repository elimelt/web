// The 24 flights cut over three machines. Each machine sorts its destinations
// and writes one file per reducer; each reducer merges the files meant for it.

export const MACHINES = 3;
export const REDUCERS = 3;

export interface Setup {
  /** Where a line goes: the reducer its hash names, or the next one in turn. */
  by: "hash" | "turn";
  /** Whether each machine runs uniq -c before it sends. */
  early: boolean;
  /** What the reducer does with the lines: count them, or add up the numbers they carry. */
  end: "count" | "add";
}

export interface Line {
  key: string;
  n: number;
}

export interface Row extends Line {
  /** True when this is the key's whole count. */
  right: boolean;
}

/** The hash of partition.awk: h = 31h + code, modulo 2^31 - 1. */
export function hash(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (31 * h + key.charCodeAt(i)) % 2147483647;
  return h;
}

export const count = (keys: string[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
};

export interface Outcome {
  /** files[m][r]: what machine m wrote for reducer r. */
  files: Line[][][];
  /** rows[r]: what reducer r prints. */
  rows: Row[][];
  sent: number;
  /** Keys whose count came out wrong or in pieces. */
  wrong: number;
}

export function shuffle(keys: string[], s: Setup): Outcome {
  const per = Math.ceil(keys.length / MACHINES);
  const files = Array.from({ length: MACHINES }, (_, m) => {
    const part = keys.slice(m * per, (m + 1) * per).sort();
    const lines: Line[] = s.early ? [...count(part)].map(([key, n]) => ({ key, n })) : part.map((key) => ({ key, n: 1 }));
    const out: Line[][] = Array.from({ length: REDUCERS }, () => []);
    lines.forEach((l, i) => out[s.by === "hash" ? hash(l.key) % REDUCERS : i % REDUCERS].push(l));
    return out;
  });
  const truth = count(keys);
  const rows = Array.from({ length: REDUCERS }, (_, r) => {
    const total = new Map<string, number>();
    for (const l of files.flatMap((f) => f[r])) total.set(l.key, (total.get(l.key) ?? 0) + (s.end === "add" ? l.n : 1));
    return [...total].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, n]) => ({ key, n, right: n === truth.get(key) }));
  });
  const bad = new Set(rows.flat().filter((x) => !x.right).map((x) => x.key));
  return { files, rows, sent: files.flat(2).length, wrong: bad.size };
}
