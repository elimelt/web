// Sixteen batches reach the disk one at a time, each as one sorted file, and
// the reader decides when files are merged. A merge takes a file and every
// newer one and writes all their batches again. No batch replaces records of
// another, so a merged file is as large as the files that went into it.

export const BATCHES = 16;
export const LIMITS = [1, 2, 3, 4, 6, 16];

export interface State {
  /** How many files a read may have to open. */
  limit: number;
  /** Batches in each file, oldest first. */
  files: number[];
  /** How often each batch has been written, oldest first. */
  times: number[];
  /** Batches written by the last step, for drawing: from this one to the newest. */
  from: number;
}

export const start = (limit: number): State => ({ limit, files: [], times: [], from: 0 });
export const total = (s: State): number => s.times.reduce((a, b) => a + b, 0);
export const crowded = (s: State): boolean => s.files.length > s.limit;
export const done = (s: State): boolean => s.times.length === BATCHES && !crowded(s);

export function write(s: State): State {
  if (crowded(s) || s.times.length === BATCHES) return s;
  return { ...s, files: [...s.files, 1], times: [...s.times, 1], from: s.times.length };
}

/** Merges file i with every newer file. */
export function merge(s: State, i: number): State {
  if (i < 0 || i >= s.files.length - 1) return s;
  const from = s.files.slice(0, i).reduce((a, b) => a + b, 0);
  return { ...s, files: [...s.files.slice(0, i), s.times.length - from], times: s.times.map((t, b) => (b < from ? t : t + 1)), from };
}

/** Which file to merge from when there are too many. */
export type Policy = (files: number[]) => number;
export const cheapest: Policy = (files) => files.length - 2;
export const everything: Policy = () => 0;

export function run(s: State, policy: Policy): State {
  while (!done(s)) s = crowded(s) ? merge(s, policy(s.files)) : write(s);
  return s;
}

/**
 * The least writing that keeps a read to `limit` files after every batch, by
 * trying every plan: all the file layouts that can be reached, batch by batch.
 */
export function best(limit: number, from: State = start(limit)): { total: number; plan: (number | null)[] } {
  type Node = { cost: number; plan: (number | null)[] };
  let layouts = new Map<string, Node>([[from.files.join(), { cost: total(from), plan: [] }]]);
  const settle = (arrived: Map<string, Node>) => {
    const next = new Map<string, Node>();
    const keep = (files: number[], n: Node) => {
      const key = files.join();
      if (files.length <= limit && n.cost < (next.get(key)?.cost ?? Infinity)) next.set(key, n);
    };
    for (const [key, n] of arrived) {
      const files = key ? key.split(",").map(Number) : [];
      keep(files, n);
      // Merging twice before the next batch never helps: the wider merge alone does it.
      for (let i = 0; i < files.length - 1; i++) {
        const size = files.slice(i).reduce((a, b) => a + b, 0);
        keep([...files.slice(0, i), size], { cost: n.cost + size, plan: [...n.plan, i] });
      }
    }
    return next;
  };
  layouts = settle(layouts);
  for (let b = from.times.length; b < BATCHES; b++) {
    layouts = settle(new Map([...layouts].map(([k, n]) => [k ? `${k},1` : "1", { cost: n.cost + 1, plan: [...n.plan, null] }])));
  }
  let least: Node = { cost: Infinity, plan: [] };
  for (const n of layouts.values()) if (n.cost < least.cost) least = n;
  return { total: least.cost, plan: least.plan };
}

export function follow(s: State, plan: (number | null)[]): State {
  return plan.reduce((at, step) => (step === null ? write(at) : merge(at, step)), s);
}
