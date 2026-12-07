// Huffman's algorithm on the character counts of a text, kept step by step so
// the figure can show the forest after any number of merges. No DOM here: the
// tests and render.ts run it in Node.
//
// Tie-breaking is fixed so the build, the browser and the Python reference in
// the tests agree on every code length: leaves are numbered by (count, code
// point) ascending, merged nodes get the next numbers in creation order, and
// each merge pops the two smallest (weight, id) pairs. The second node popped
// (the heavier, or the later on a tie) takes bit 0 and is drawn above the first.

export interface Leaf {
  sym: string; // one Unicode code point
  count: number;
}

export interface Merge {
  zero: number; // node id that takes bit 0 (second popped)
  one: number; // node id that takes bit 1 (first popped)
  weight: number;
}

export interface Huffman {
  total: number; // number of symbols in the text
  leaves: Leaf[]; // leaf i is node i
  merges: Merge[]; // merge j creates node leaves.length + j
  rows: number[]; // leaf ids in drawing order, top to bottom
  lengths: number[]; // code length per leaf id
  codes: string[]; // full codeword per leaf id
  entropy: number; // order-0 entropy of the counts, bits per symbol
  average: number; // sum p_i * length_i, bits per symbol
}

/** Code points of the text with their counts, ordered by (count, code point) ascending. */
export function countSymbols(text: string): Leaf[] {
  const counts = new Map<string, number>();
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  return [...counts]
    .map(([sym, count]) => ({ sym, count }))
    .sort((a, b) => a.count - b.count || a.sym.codePointAt(0)! - b.sym.codePointAt(0)!);
}

/** Shannon entropy, in bits, of the distribution given by positive counts. */
export function entropy(counts: number[]): number {
  const n = counts.reduce((a, b) => a + b, 0);
  let h = 0;
  for (const c of counts) if (c > 0) h += (c / n) * Math.log2(n / c);
  return h;
}

/** A binary min-heap of node ids keyed by (weight, id). */
class Heap {
  private a: number[] = [];
  constructor(private w: number[]) {}
  private less(i: number, j: number) {
    const x = this.a[i], y = this.a[j];
    return this.w[x] < this.w[y] || (this.w[x] === this.w[y] && x < y);
  }
  get size() {
    return this.a.length;
  }
  push(id: number) {
    const a = this.a;
    a.push(id);
    for (let i = a.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }
  pop(): number {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && this.less(l, m)) m = l;
        if (r < a.length && this.less(r, m)) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

export function huffman(leaves: Leaf[]): Huffman {
  const n = leaves.length;
  const weight = leaves.map((l) => l.count);
  const heap = new Heap(weight);
  for (let i = 0; i < n; i++) heap.push(i);
  const merges: Merge[] = [];
  while (heap.size > 1) {
    const one = heap.pop();
    const zero = heap.pop();
    const id = weight.length;
    weight.push(weight[one] + weight[zero]);
    merges.push({ zero, one, weight: weight[id] });
    heap.push(id);
  }
  const codes: string[] = new Array(n).fill("");
  const rows: number[] = [];
  if (n === 1) {
    codes[0] = "0"; // a code needs at least one bit per symbol
    rows.push(0);
  } else if (n > 1) {
    const walk = (id: number, prefix: string) => {
      if (id < n) {
        codes[id] = prefix;
        rows.push(id);
      } else {
        const m = merges[id - n];
        walk(m.zero, prefix + "0");
        walk(m.one, prefix + "1");
      }
    };
    walk(n + merges.length - 1, "");
  }
  const total = weight.slice(0, n).reduce((a, b) => a + b, 0);
  const lengths = codes.map((c) => c.length);
  const average = total ? leaves.reduce((s, l, i) => s + l.count * lengths[i], 0) / total : 0;
  return { total, leaves, merges, rows, lengths, codes, entropy: entropy(leaves.map((l) => l.count)), average };
}

/**
 * Each leaf's codeword as known after the first k merges: the bits that those
 * merges prepended. Merges build the code from its last bit toward its first.
 */
export function partialCodes(h: Huffman, k: number): string[] {
  const n = h.leaves.length;
  if (n === 1) return [h.codes[0]];
  const parent = new Array(n + h.merges.length).fill(-1);
  h.merges.forEach((m, j) => (parent[m.zero] = parent[m.one] = n + j));
  return h.leaves.map((_, i) => {
    let bits = "";
    for (let node = i; parent[node] >= 0 && parent[node] - n < k; node = parent[node]) {
      bits = (h.merges[parent[node] - n].zero === node ? "0" : "1") + bits;
    }
    return bits;
  });
}

/** The leaf ids under a node. */
export function leavesUnder(h: Huffman, id: number): number[] {
  const n = h.leaves.length;
  if (id < n) return [id];
  const m = h.merges[id - n];
  return [...leavesUnder(h, m.zero), ...leavesUnder(h, m.one)];
}

/** Kraft sum, sum of 2^-l over the code lengths. */
export const kraft = (lengths: number[]): number => lengths.reduce((s, l) => s + 2 ** -l, 0);

/** Encodes text with the code, as a bit string. */
export function encode(h: Huffman, text: string): string {
  const index = new Map(h.leaves.map((l, i) => [l.sym, i]));
  let out = "";
  for (const ch of text) out += h.codes[index.get(ch)!];
  return out;
}

/** Decodes a bit string by walking the tree from the root. */
export function decode(h: Huffman, bits: string): string {
  const n = h.leaves.length;
  if (n === 1) return h.leaves[0].sym.repeat(bits.length);
  const root = n + h.merges.length - 1;
  let out = "";
  let node = root;
  for (const b of bits) {
    const m = h.merges[node - n];
    node = b === "0" ? m.zero : m.one;
    if (node < n) {
      out += h.leaves[node].sym;
      node = root;
    }
  }
  return out;
}
