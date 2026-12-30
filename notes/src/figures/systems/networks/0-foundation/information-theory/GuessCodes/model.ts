// Huffman's code for a list of symbols, beside the surprise of each symbol.
// Ties are broken by (weight, order of creation), as in huffman_reference.py,
// so the build, the browser and the reference agree on every code length.

export interface Row<T> {
  symbol: T;
  count: number;
  /** log2(1 / share): what this symbol would cost if codewords could have any length. */
  surprise: number;
  code: string;
}

export interface Code<T> {
  rows: Row<T>[]; // most frequent first
  symbols: number;
  bits: number; // the whole message in this code
  floor: number; // symbols x entropy
}

export function huffman<T extends string | number>(message: T[]): Code<T> {
  const counts = new Map<T, number>();
  for (const s of message) counts.set(s, (counts.get(s) ?? 0) + 1);
  const order = (s: T): number => (typeof s === "string" ? s.codePointAt(0)! : Number(s));
  const leaves = [...counts].sort((a, b) => a[1] - b[1] || order(a[0]) - order(b[0]));

  interface Node { weight: number; id: number; leaves: number[] }
  const codes = leaves.map(() => "");
  let nodes: Node[] = leaves.map(([, weight], id) => ({ weight, id, leaves: [id] }));
  let id = nodes.length;
  while (nodes.length > 1) {
    nodes.sort((a, b) => a.weight - b.weight || a.id - b.id);
    const [one, zero, ...rest] = nodes;
    // A merge puts one more bit in front of every codeword below it.
    for (const l of one.leaves) codes[l] = "1" + codes[l];
    for (const l of zero.leaves) codes[l] = "0" + codes[l];
    nodes = [...rest, { weight: one.weight + zero.weight, id: id++, leaves: [...one.leaves, ...zero.leaves] }];
  }
  if (leaves.length === 1) codes[0] = "0"; // a symbol can't take less than one bit

  const n = message.length;
  const rows = leaves
    .map(([symbol, count], i) => ({ symbol, count, surprise: Math.log2(n / count), code: codes[i] }))
    .sort((a, b) => b.count - a.count || order(a.symbol) - order(b.symbol));
  return {
    rows,
    symbols: n,
    bits: rows.reduce((s, r) => s + r.count * r.code.length, 0),
    floor: rows.reduce((s, r) => s + r.count * r.surprise, 0),
  };
}

/** Reads the message back: no codeword begins another, so no separators are needed. */
export function decode<T>(code: Code<T>, bits: string): T[] {
  const by = new Map(code.rows.map((r) => [r.code, r.symbol]));
  const out: T[] = [];
  let word = "";
  for (const b of bits) {
    word += b;
    if (by.has(word)) {
      out.push(by.get(word)!);
      word = "";
    }
  }
  if (word) throw new Error("ends inside a codeword");
  return out;
}
