// The split tree's model: the recursion tree of a split-and-merge algorithm
// whose call on m elements does m units of work (divide plus combine) and
// splits into two calls of sizes s and m - s, 1 <= s <= m - 1, until calls of
// one element. The reader sets the split of any call; a call the reader has
// not set uses the split ratio of its nearest set ancestor, or halves. No DOM.

export const N = 64;

/** A call's position in the tree: "" is the root, then L or R per level. */
export type Path = string;

export interface Node {
  path: Path;
  /** The call works on elements lo .. hi - 1. */
  lo: number;
  hi: number;
  depth: number;
  /** Size of the left call; 0 for a leaf (one element). */
  split: number;
  /** True when the reader set this call's split; false when inherited. */
  own: boolean;
}

export interface Tree {
  n: number;
  /** Nodes in preorder. */
  nodes: Node[];
  depth: number;
  /** levelWork[d] = sum of the sizes of the calls at depth d. */
  levelWork: number[];
  total: number;
}

/** Ratios the reader set, by path. A ratio is s / m at the time it was set. */
export type Ratios = Record<Path, number>;

/** The left size a ratio gives a call of size m: rounded, and at least 1 on each side. */
export const splitOf = (ratio: number, m: number): number => Math.min(m - 1, Math.max(1, Math.round(ratio * m)));

export function build(ratios: Ratios, n: number = N): Tree {
  const nodes: Node[] = [];
  const levelWork: number[] = [];
  let depth = 0;
  let total = 0;
  // Explicit stack, preorder: a 1 | m - 1 split makes the tree n - 1 deep.
  const stack: Array<{ path: Path; lo: number; hi: number; depth: number; ratio: number }> = [{ path: "", lo: 0, hi: n, depth: 0, ratio: 0.5 }];
  while (stack.length) {
    const c = stack.pop()!;
    const m = c.hi - c.lo;
    const own = Object.prototype.hasOwnProperty.call(ratios, c.path) && m > 1;
    const ratio = own ? ratios[c.path] : c.ratio;
    const split = m > 1 ? splitOf(ratio, m) : 0;
    nodes.push({ path: c.path, lo: c.lo, hi: c.hi, depth: c.depth, split, own });
    levelWork[c.depth] = (levelWork[c.depth] ?? 0) + m;
    total += m;
    if (c.depth > depth) depth = c.depth;
    if (m > 1) {
      stack.push({ path: c.path + "R", lo: c.lo + split, hi: c.hi, depth: c.depth + 1, ratio });
      stack.push({ path: c.path + "L", lo: c.lo, hi: c.lo + split, depth: c.depth + 1, ratio });
    }
  }
  return { n, nodes, depth, levelWork, total };
}

/** Sets a call's split to s elements on the left, returning new ratios. */
export function setSplit(ratios: Ratios, node: Node, s: number): Ratios {
  const m = node.hi - node.lo;
  const left = Math.min(m - 1, Math.max(1, Math.round(s)));
  return { ...ratios, [node.path]: left / m };
}

/**
 * Depth and total work when every call on an input of n elements uses one
 * ratio. Calls of equal size are identical, so this fills a table by size in
 * O(n) instead of walking the 2n - 1 calls.
 */
export function uniform(ratio: number, n: number): { depth: number; total: number } {
  const depth = new Float64Array(n + 1);
  const work = new Float64Array(n + 1);
  work[1] = 1;
  for (let m = 2; m <= n; m++) {
    const s = splitOf(ratio, m);
    depth[m] = 1 + Math.max(depth[s], depth[m - s]);
    work[m] = m + work[s] + work[m - s];
  }
  return { depth: depth[n], total: work[n] };
}

/** Closed forms for n = 2^k: halving everywhere, and peeling one element per call. */
export const halvingTotal = (n: number): number => n * (Math.log2(n) + 1);
export const peelTotal = (n: number): number => (n * (n + 1)) / 2 - 1 + n;
