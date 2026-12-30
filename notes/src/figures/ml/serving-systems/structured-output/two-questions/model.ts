// How a token filter and exact conditioning choose among the allowed words,
// from the next-token probabilities that distortion.py recorded from T5.
//
// A node is a token path whose text begins an allowed word. At each node the
// recording keeps the probability of every allowed next token (cont: [child,
// p]) and the total probability of the tokens that end each word (term: word
// -> p). All other tokens are the ones the filter removes.

export type Row = { cont: [number, number][]; term: Record<string, number> };
export type Prompt = { word: string; ctx: string; rows: Row[]; exact: number[]; masked: number[] };
export type Tree = { words: string[]; pieces: string[]; prompts: Prompt[] };

/** What the filter lets through at a node. */
export const allowed = (r: Row): number => r.cont.reduce((z, [, p]) => z + p, 0) + Object.values(r.term).reduce((z, p) => z + p, 0);

/** The chance that the model, left alone from each node on, ends in an allowed word. */
export function future(rows: Row[]): number[] {
  const c = new Array<number>(rows.length).fill(0);
  for (let i = rows.length - 1; i >= 0; i--) {
    c[i] = Object.values(rows[i].term).reduce((s, p) => s + p, 0) + rows[i].cont.reduce((s, [j, p]) => s + p * c[j], 0);
  }
  return c;
}

/** One way to spell one word, with the share of the output that takes it under each question. */
export interface Path { nodes: number[]; word: number; masked: number; exact: number }

export function paths(rows: Row[]): Path[] {
  const c = future(rows);
  const out: Path[] = [];
  const walk = (i: number, nodes: number[], masked: number, p: number) => {
    const z = allowed(rows[i]);
    if (!z) return;
    for (const w in rows[i].term) out.push({ nodes, word: Number(w), masked: (masked * rows[i].term[w]) / z, exact: (p * rows[i].term[w]) / c[0] });
    for (const [j, q] of rows[i].cont) walk(j, [...nodes, j], (masked * q) / z, p * q);
  };
  walk(0, [], 1, 1);
  return out;
}

export function words(rows: Row[], n: number): { masked: number[]; exact: number[] } {
  const masked = new Array<number>(n).fill(0);
  const exact = new Array<number>(n).fill(0);
  for (const p of paths(rows)) {
    masked[p.word] += p.masked;
    exact[p.word] += p.exact;
  }
  return { masked, exact };
}

/** What is drawn: the first tokens, and the words each of them leads to. */
export interface Leaf { word: string; rest: string[]; masked: number; exact: number }
export interface Branch { piece: string; p: number; c: number; masked: number; exact: number; leaves: Leaf[] }
export interface Drawing { ctx: string; word: string; removed: number; branches: Branch[]; other: { masked: number; exact: number }; totals: { word: string; masked: number; exact: number }[] }

/** Words that get less than this under both questions share the last row. */
export const SMALL = 0.025;

export function drawing(tree: Tree, k: number): Drawing {
  const { rows, ctx, word } = tree.prompts[k];
  const c = future(rows);
  const z = allowed(rows[0]);
  const all = paths(rows);
  const other = { masked: 0, exact: 0 };
  // A first token that is a whole word and more, such as " any,", has no branch of its own.
  for (const path of all) if (!path.nodes.length) for (const q of ["masked", "exact"] as const) other[q] += path[q];
  const branches = rows[0].cont.map(([child, p]): Branch => {
    const by = new Map<number, Leaf & { best: number }>();
    for (const path of all) {
      if (path.nodes[0] !== child) continue;
      const leaf = by.get(path.word) ?? { word: tree.words[path.word], rest: [], masked: 0, exact: 0, best: -1 };
      const size = Math.max(path.masked, path.exact);
      if (size > leaf.best) {
        leaf.best = size;
        leaf.rest = path.nodes.slice(1).map((j) => tree.pieces[j]);
      }
      leaf.masked += path.masked;
      leaf.exact += path.exact;
      by.set(path.word, leaf);
    }
    const leaves: Leaf[] = [];
    for (const { best: _, ...leaf } of by.values()) {
      if (Math.max(leaf.masked, leaf.exact) >= SMALL) leaves.push(leaf);
      else {
        other.masked += leaf.masked;
        other.exact += leaf.exact;
      }
    }
    leaves.sort((a, b) => b.masked - a.masked);
    return { piece: tree.pieces[child], p, c: c[child], masked: leaves.reduce((s, l) => s + l.masked, 0), exact: leaves.reduce((s, l) => s + l.exact, 0), leaves };
  });
  const w = words(rows, tree.words.length);
  return {
    ctx,
    word,
    removed: 1 - z,
    branches: branches.filter((b) => b.leaves.length).sort((a, b) => b.p - a.p),
    other,
    totals: tree.words.map((name, i) => ({ word: name, masked: w.masked[i], exact: w.exact[i] })),
  };
}
