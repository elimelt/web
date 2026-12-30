// Skip lists and treaps over keys 0, 1, 2, ..., given only the number drawn for each: heights for the list,
// priorities for the treap. The tests rebuild both with pointers.

export interface Visit {
  key: number;
  level: number;
  /** The search moved to the key; otherwise the key stopped it on this level. */
  moved: boolean;
}

/** Every comparison with a key that a search of the list makes, before the last test for equality. */
export function listSearch(heights: number[], target: number): Visit[] {
  const visits: Visit[] = [];
  let at = -1;
  for (let level = heights.reduce((a, b) => Math.max(a, b), 0); level >= 1; level--) {
    for (;;) {
      let next = at + 1;
      while (next < heights.length && heights[next] < level) next++;
      if (next === heights.length) break;
      const moved = next < target;
      visits.push({ key: next, level, moved });
      if (!moved) break;
      at = next;
    }
  }
  return visits;
}

/** Comparisons to find each key, counting one per move, one that ends each level and one for equality. */
export function listCosts(heights: number[]): number[] {
  const n = heights.length;
  const top = heights.reduce((a, b) => Math.max(a, b), 0);
  // reach[i]: the tallest from i on, which is how many levels end with a comparison.
  const costs = new Array<number>(n).fill(0);
  let reach = 0;
  for (let i = n - 1; i >= 0; i--) {
    reach = Math.max(reach, heights[i]);
    costs[i] = reach + 1;
  }
  // The search moves to every earlier key that nothing between it and the target is taller than.
  const open = new Array<number>(top + 1).fill(0);
  let moves = 0;
  for (let i = 0; i < n; i++) {
    costs[i] += moves;
    for (let h = 0; h < heights[i]; h++) {
      moves -= open[h];
      open[h] = 0;
    }
    open[heights[i]]++;
    moves++;
  }
  return costs;
}

export interface Tree {
  root: number;
  parent: number[];
  /** 1 for the root. */
  depth: number[];
}

/** The tree with the highest number of every stretch on top; of equals, the smallest key. */
export function treeOf(drawn: number[]): Tree {
  const parent = new Array<number>(drawn.length).fill(-1);
  const stack: number[] = [];
  for (let k = 0; k < drawn.length; k++) {
    let last = -1;
    while (stack.length && drawn[stack[stack.length - 1]] < drawn[k]) last = stack.pop()!;
    if (last >= 0) parent[last] = k;
    if (stack.length) parent[k] = stack[stack.length - 1];
    stack.push(k);
  }
  const depth = new Array<number>(drawn.length).fill(0);
  const deep = (k: number): number => (depth[k] ||= parent[k] < 0 ? 1 : deep(parent[k]) + 1);
  for (let k = 0; k < drawn.length; k++) deep(k);
  return { root: stack[0] ?? -1, parent, depth };
}

export const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Mulberry32, so that every reader sees the same draws. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---- The figure where keys are deleted ---- */

export const N = 256;
export const MOST = 192;
/** Picked so that half the keys have height 1 and the means are near those of many draws. */
export const SEED = 5349;

/** "staircase" is the highest as well, but leaves the longest run of them whose numbers rise from left to right. */
export type How = "random" | "highest" | "staircase";
export interface Side {
  drawn: number[];
  /** Whether each key is still there. */
  there: boolean[];
  /** Comparisons to find each key; a deleted key has those of the next one left. */
  cost: number[];
  mean: number;
  /** The keys that were spared as a staircase. */
  stairs: number[];
}

export interface Draws {
  heights: number[];
  priorities: number[];
  luck: number[];
}

export function draw(seed: number, n = N): Draws {
  const r = random(seed);
  const heights = Array.from({ length: n }, () => {
    let h = 1;
    while (r() < 0.5) h++;
    return h;
  });
  return { heights, priorities: Array.from({ length: n }, r), luck: Array.from({ length: n }, r) };
}

/** Places of one longest run of numbers that rise from left to right. */
export function longestRise(xs: number[]): number[] {
  // ends[l]: where a run of l + 1 numbers can end lowest.
  const ends: number[] = [];
  const before: number[] = [];
  xs.forEach((x, i) => {
    let l = 0;
    while (l < ends.length && xs[ends[l]] < x) l++;
    before[i] = l ? ends[l - 1] : -1;
    ends[l] = i;
  });
  const run: number[] = [];
  for (let i = ends[ends.length - 1] ?? -1; i >= 0; i = before[i]) run.push(i);
  return run.reverse();
}

/** The `count` highest keys but for a staircase: of the m highest, all outside the longest rise, for the m that fits. */
function sparing(drawn: number[], highestFirst: number[], count: number): { gone: Set<number>; stairs: number[] } {
  let found = { gone: new Set<number>(), stairs: [] as number[] };
  for (let m = count; m <= drawn.length; m++) {
    const high = highestFirst.slice(0, m).sort((a, b) => a - b);
    const stairs = longestRise(high.map((k) => drawn[k])).map((i) => high[i]);
    // One key more is one more deleted or one more stair, so every count comes up.
    if (m - stairs.length > count) break;
    found = { gone: new Set(high.filter((k) => !stairs.includes(k))), stairs };
  }
  return found;
}

/** Deletes `count` keys, equals in random order. */
function without(drawn: number[], luck: number[], how: How, count: number, costs: (left: number[]) => number[]): Side {
  const sign = how === "random" ? 0 : -1;
  const order = drawn.map((_, k) => k).sort((a, b) => sign * (drawn[a] - drawn[b]) || luck[a] - luck[b]);
  const { gone, stairs } = how === "staircase" ? sparing(drawn, order, count) : { gone: new Set(order.slice(0, count)), stairs: [] };
  const there = drawn.map((_, k) => !gone.has(k));
  const found = costs(drawn.filter((_, k) => there[k]));
  let next = 0;
  const cost = there.map((t) => found[Math.min(t ? next++ : next, found.length - 1)] ?? 0);
  return { drawn, there, cost, mean: mean(found), stairs };
}

export const list = (d: Draws, how: How, count: number): Side => without(d.heights, d.luck, how, count, listCosts);
export const treap = (d: Draws, how: How, count: number): Side => without(d.priorities, d.luck, how, count, (p) => treeOf(p).depth);

/** Paint as attributes, which the stylesheet overrides: a feed or a print engine without it still gets a readable drawing. */
export const PAINT = {
  search: "#dd6f1f",
  ink: "#3d3d39",
  line: "#6b6b65",
  faint: "#e2e2dd",
  paper: "#ffffff",
};
