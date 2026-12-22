// The Merkle anti-entropy figure's model: two replicas of one key range, a
// binary Merkle tree over each (leaves hash one key and its value, parents
// hash their children, as section 4.7 of the Dynamo paper describes), and the
// recursive comparison that descends only into subtrees whose hashes differ.
// The hash is 32-bit FNV-1a; the figure shows its first four hex digits.

export const KEYS = "abcdefghijklmnop".split("");
export const N = KEYS.length;
export const LEVELS = Math.log2(N) + 1;

export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export const hex = (h: number): string => h.toString(16).padStart(8, "0");

/** Heap layout: node 1 is the root, node i has children 2i and 2i+1, leaves are N..2N-1. */
export function tree(values: number[]): number[] {
  const t = new Array<number>(2 * N).fill(0);
  for (let i = 0; i < N; i++) t[N + i] = fnv1a(`${KEYS[i]}=${values[i]}`);
  for (let i = N - 1; i >= 1; i--) t[i] = fnv1a(hex(t[2 * i]) + hex(t[2 * i + 1]));
  return t;
}

export interface Comparison {
  /** Nodes whose hashes were compared, in the order of the descent. */
  compared: number[];
  /** Compared nodes whose hashes differed. */
  differing: number[];
  /** Keys found out of sync (indices). */
  keys: number[];
}

export function compare(a: number[], b: number[]): Comparison {
  const ta = tree(a);
  const tb = tree(b);
  const out: Comparison = { compared: [], differing: [], keys: [] };
  const visit = (i: number) => {
    out.compared.push(i);
    if (ta[i] === tb[i]) return;
    out.differing.push(i);
    if (i >= N) out.keys.push(i - N);
    else {
      visit(2 * i);
      visit(2 * i + 1);
    }
  };
  visit(1);
  return out;
}

export const depthOf = (i: number): number => Math.floor(Math.log2(i));

/**
 * Hashes compared when the same keys differ in a range of 2^log2 keys, key k
 * of the figure standing at position k * 2^(log2 - 4). Subtrees holding no
 * differing key hash the same on both replicas, so the descent stops there.
 */
export function comparedInRange(keys: number[], log2: number): number {
  const stride = 2 ** (log2 - Math.log2(N));
  const pos = keys.map((k) => k * stride).sort((x, y) => x - y);
  const count = (lo: number, hi: number, from: number, to: number): number => {
    if (from >= to || hi - lo === 1) return 1;
    const mid = (lo + hi) / 2;
    let split = from;
    while (split < to && pos[split] < mid) split++;
    return 1 + count(lo, mid, from, split) + count(mid, hi, split, to);
  };
  return count(0, 2 ** log2, 0, pos.length);
}

export function initialValues(): { a: number[]; b: number[] } {
  // Fixed contents so the build and the browser start from the same trees.
  const a = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7, 9, 3];
  const b = [...a];
  b[5] = 1;
  return { a, b };
}
