// Work stealing in unit steps, on any tree of tasks. A call that splits makes
// two calls and a join; every call and every join takes one tick, unless
// `cost` says otherwise. The worker pushes the second child and goes on with
// the first. In a tick a worker runs its node, or the newest task of its own
// deque, or makes one attempt to steal. A stolen task starts in the next tick.
//
// Same rules, worker order and random draws as the note's ws_sim.py, which
// the tests replay.

/** Calls in the order one worker alone would make them. */
export interface Tree {
  lo: number[];
  hi: number[];
  depth: number[];
  parent: number[];
  /** First and second child, or -1. */
  first: number[];
  second: number[];
}

/** The calls of a program over [0, size) that cuts each range at a share `cut` of it. */
export function rangeTree(size: number, cut: number | ((lo: number, hi: number) => number)): Tree {
  const t: Tree = { lo: [], hi: [], depth: [], parent: [], first: [], second: [] };
  const todo: [number, number, number, number, boolean][] = [[0, size, 0, -1, false]];
  while (todo.length) {
    const [lo, hi, depth, parent, isSecond] = todo.pop()!;
    const id = t.lo.length;
    t.lo.push(lo);
    t.hi.push(hi);
    t.depth.push(depth);
    t.parent.push(parent);
    t.first.push(-1);
    t.second.push(-1);
    if (parent >= 0) (isSecond ? t.second : t.first)[parent] = id;
    const n = hi - lo;
    if (n < 2) continue;
    const share = typeof cut === "number" ? cut : cut(lo, hi);
    const mid = lo + Math.max(1, Math.min(n - 1, Math.round(n * share)));
    todo.push([mid, hi, depth + 1, id, true], [lo, mid, depth + 1, id, false]);
  }
  return t;
}

/** Nodes in total (T1) and on the longest chain (Tinf). */
export function size(t: Tree): { work: number; span: number } {
  const span = t.lo.map(() => 1);
  let splits = 0;
  for (let i = t.lo.length - 1; i >= 0; i--) {
    if (t.first[i] < 0) continue;
    splits++;
    span[i] = 2 + Math.max(span[t.first[i]], span[t.second[i]]);
  }
  return { work: t.lo.length + splits, span: span[0] };
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Steal { tick: number; thief: number; victim: number; call: number }

export interface Options {
  tree: Tree;
  workers: number;
  seed?: number;
  /** Which place of the victim's deque to take, 0 the oldest. Null stops the run here. */
  pick?: (deque: number[], thief: number) => number | null;
  /** The worker to try. By default any other one, at random. */
  victim?: (thief: number, random: () => number) => number;
  /** Calls each worker starts with. By default worker 0 has the root. */
  start?: number[][];
  /** Ticks a leaf takes for a worker. */
  cost?: (call: number, worker: number) => number;
}

export interface Run {
  ticks: number;
  work: number;
  attempts: number;
  steals: Steal[];
  /** Per call: who ran it, or -1, and in which tick. */
  by: number[];
  at: number[];
  /** Calls whose children have both been joined, or leaves that ran: the tick. */
  joined: number[];
  deques: number[][];
  /** Per worker: the last tick in which it worked, on a call or a join. */
  worked: number[];
  /** Whose turn it was when `pick` stopped the run, or -1 once it is done. */
  waiting: number;
  /** The most tasks one deque ever held. */
  peak: number;
}

export function run({ tree, workers: P, seed = 1, pick = () => 0, victim, start, cost }: Options): Run {
  const random = mulberry32(seed);
  const n = tree.lo.length;
  const by = new Array<number>(n).fill(-1);
  const at = new Array<number>(n).fill(-1);
  const joined = new Array<number>(n).fill(-1);
  const left = new Array<number>(n).fill(2);
  const deques: number[][] = Array.from({ length: P }, (_, w) => [...(start?.[w] ?? [])]);
  // A node is a call id, or ~id for its join.
  const hand: (number | null)[] = Array.from({ length: P }, () => null);
  const busy = new Array<number>(P).fill(0);
  if (!start) hand[0] = 0;
  const other = victim ?? ((w, r) => { const v = Math.floor(r() * (P - 1)); return v >= w ? v + 1 : v; });
  const worked = new Array<number>(P).fill(0);
  const steals: Steal[] = [];
  let work = 0, attempts = 0, peak = 0, ticks = 0;
  const out = (waiting: number): Run => ({ ticks, work, attempts, steals, by, at, joined, deques, worked, waiting, peak });

  for (;;) {
    ticks++;
    let done = false;
    for (let w = 0; w < P; w++) {
      let node = hand[w];
      if (node === null && deques[w].length) node = deques[w].pop()!;
      if (node === null) {
        if (P > 1) {
          const v = other(w, random);
          if (deques[v].length) {
            const i = pick(deques[v], w);
            if (i === null) return out(w);
            const call = deques[v].splice(i, 1)[0];
            hand[w] = call;
            steals.push({ tick: ticks, thief: w, victim: v, call });
          }
        }
        attempts++;
        continue;
      }
      work++;
      worked[w] = ticks;
      hand[w] = null;
      let ended = -1;
      if (node >= 0) {
        if (!busy[w]) { by[node] = w; at[node] = ticks; }
        const a = tree.first[node];
        if (a >= 0) {
          deques[w].push(tree.second[node]);
          hand[w] = a;
        } else {
          if (!busy[w]) busy[w] = cost ? cost(node, w) : 1;
          if (--busy[w]) hand[w] = node;
          else ended = node;
        }
      } else ended = ~node;
      if (ended >= 0) {
        joined[ended] = ticks;
        const up = tree.parent[ended];
        if (up < 0) done = true;
        else if (--left[up] === 0) hand[w] = ~up;
      }
      peak = Math.max(peak, deques[w].length);
    }
    if (done) return out(-1);
  }
}
