// Which scores five sparse attention methods compute, and which keys they can
// throw away, on one recorded head. Every method may read 8 keys at a time.

import head from "../../../../../../content/ml/serving-systems/sparsity-notes-experiments/head.json" with { type: "json" };

export const T = head.text.length;
export const { q, k, bucket, score } = head;

/** The keys each query reads: read[t] holds positions up to t, in order. */
export type Reads = number[][];

const upTo = (n: number): number[] => Array.from({ length: Math.max(0, n) }, (_, i) => i);
const dot = (a: number[], b: number[]): number => a.reduce((s, x, i) => s + x * b[i]!, 0);
const best = (xs: number[], n: number, value: (i: number) => number): number[] => [...xs].sort((a, b) => value(b) - value(a)).slice(0, n);
const inOrder = (xs: number[]): number[] => [...xs].sort((a, b) => a - b);

const each = (keys: (t: number) => number[]): Reads => upTo(T).map((t) => inOrder(keys(t)));

export const full = (): Reads => each((t) => upTo(t + 1));

export const scfa = (): Reads => each((t) => upTo(t + 1).filter((i) => bucket[i] === bucket[t]));

export const sparsek = (top = 4, window = 4): Reads =>
  each((t) => {
    const old = upTo(t + 1 - window);
    return [...best(old, top, (i) => score[i]!), ...upTo(t + 1).slice(old.length)];
  });

export const moa = (first = 1, span = 7): Reads => each((t) => upTo(t + 1).filter((i) => i < first || i > t - span));

export function h2o(budget = 8, recent = 4): Reads {
  const total = new Array<number>(T).fill(0);
  let held: number[] = [];
  return each((t) => {
    held.push(t);
    if (held.length > budget) {
      const least = best(held.filter((i) => i <= t - recent), 1, (i) => -total[i]!)[0]!;
      held = held.filter((i) => i !== least);
    }
    const e = held.map((i) => Math.exp(dot(q[t]!, k[i]!) / Math.sqrt(q[t]!.length)));
    const sum = e.reduce((a, b) => a + b, 0);
    held.forEach((i, j) => (total[i]! += e[j]! / sum));
    return held;
  });
}

export const quest = (page = 4, pages = 2): Reads =>
  each((t) => {
    const all = upTo(Math.ceil((t + 1) / page)).map((p) => upTo(Math.min((p + 1) * page, t + 1)).slice(p * page));
    const bound = (keys: number[]): number =>
      q[t]!.reduce((s, x, d) => {
        const column = keys.map((i) => k[i]![d]!);
        return s + Math.max(x * Math.min(...column), x * Math.max(...column));
      }, 0);
    return best(upTo(all.length), pages, (p) => bound(all[p]!)).flatMap((p) => all[p]!);
  });

/** True if a key that one query skips is read again by a later one. */
export const returns = (reads: Reads): boolean => reads.some((row, t) => reads[t + 1]?.some((i) => i <= t && !row.includes(i)));

export interface Method {
  id: string;
  name: string;
  looks: string;
  /** Whether a skipped key may still be wanted later, so that it has to stay. */
  keeps: boolean;
  reads: Reads;
}

export const METHODS: Method[] = [
  { id: "full", name: "Every score", looks: "nothing to choose", keeps: true, reads: full() },
  { id: "scfa", name: "SCFA", looks: "compares query and key", keeps: true, reads: scfa() },
  { id: "sparsek", name: "SparseK", looks: "looks at the key alone", keeps: false, reads: sparsek() },
  { id: "moa", name: "MoA, one head", looks: "looks at the position", keeps: false, reads: moa() },
  { id: "h2o", name: "H2O", looks: "looks at earlier queries", keeps: false, reads: h2o() },
  { id: "quest", name: "Quest", looks: "looks at this query", keeps: true, reads: quest() },
];

/** Keys still in memory after the last query. */
export const held = (m: Method): number => (m.keeps ? T : m.reads[T - 1]!.length);
export const computed = (m: Method): number => m.reads.reduce((s, r) => s + r.length, 0);
