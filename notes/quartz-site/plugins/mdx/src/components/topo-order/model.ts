// Kahn's algorithm and list scheduling on a DAG, free of the DOM.
//
// kahn() records every step of Kahn's topological sort with a chosen ready-set
// discipline (queue, stack or smallest name first). schedule() runs a
// non-preemptive list schedule of tasks with durations on p identical
// workers, as Ninja does with -j p: whenever a worker is free it takes the
// ready task of highest priority, and a phony task (duration 0) finishes at
// once without holding a worker.

/** A DAG on vertices 0..n-1; an edge [a, b] means a must come before b. */
export interface Dag {
  names: string[];
  edges: [number, number][];
}

export type Discipline = "fifo" | "lifo" | "name";

export interface KahnState {
  /** Unprocessed predecessors of each vertex. */
  indeg: number[];
  /** The ready set, the vertex the next step removes first. */
  ready: number[];
  order: number[];
  /** The vertex the last step removed, or -1 before the first step. */
  popped: number;
  /** Vertices whose count reached 0 in the last step. */
  released: number[];
}

export interface KahnRun {
  dag: Dag;
  discipline: Discipline;
  states: KahnState[];
  /** Vertices never ordered (non-empty exactly when the graph has a cycle). */
  stuck: number[];
}

export function successors(n: number, edges: [number, number][]): number[][] {
  const succ: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of edges) succ[a].push(b);
  return succ;
}

/** The ready set in removal order. */
function view(ready: number[], discipline: Discipline, names: string[]): number[] {
  if (discipline === "lifo") return [...ready].reverse();
  if (discipline === "name") return [...ready].sort((a, b) => (names[a] < names[b] ? -1 : names[a] > names[b] ? 1 : a - b));
  return [...ready];
}

export function kahn(dag: Dag, discipline: Discipline = "fifo"): KahnRun {
  const n = dag.names.length;
  const succ = successors(n, dag.edges);
  const indeg = new Array(n).fill(0);
  for (const [, b] of dag.edges) indeg[b]++;
  // ready holds vertices in insertion order; view() gives removal order
  let ready: number[] = [];
  for (let v = 0; v < n; v++) if (indeg[v] === 0) ready.push(v);
  const order: number[] = [];
  const snap = (popped: number, released: number[]): KahnState => ({
    indeg: [...indeg],
    ready: view(ready, discipline, dag.names),
    order: [...order],
    popped,
    released,
  });
  const states: KahnState[] = [snap(-1, [])];
  while (ready.length) {
    const v = view(ready, discipline, dag.names)[0];
    ready = ready.filter((x) => x !== v);
    order.push(v);
    const released: number[] = [];
    for (const w of succ[v]) {
      indeg[w]--;
      if (indeg[w] === 0) {
        ready.push(w);
        released.push(w);
      }
    }
    states.push(snap(v, released));
  }
  const done = new Set(order);
  return { dag, discipline, states, stuck: dag.names.map((_, v) => v).filter((v) => !done.has(v)) };
}

/**
 * The state after outputting `order`, a sequence of vertices chosen by the
 * reader: each must be in the ready set when it is chosen. The ready set is
 * listed by name, since no discipline picks from it. Throws on a vertex that
 * is not ready.
 */
export function replay(dag: Dag, order: number[]): KahnState {
  const n = dag.names.length;
  const succ = successors(n, dag.edges);
  const indeg = new Array(n).fill(0);
  for (const [, b] of dag.edges) indeg[b]++;
  const out = new Set<number>();
  let released: number[] = [];
  for (const v of order) {
    if (out.has(v) || indeg[v] !== 0) throw new Error(`${dag.names[v]} is not ready`);
    out.add(v);
    released = [];
    for (const w of succ[v]) if (--indeg[w] === 0) released.push(w);
  }
  const ready = view(
    dag.names.map((_, v) => v).filter((v) => !out.has(v) && indeg[v] === 0),
    "name",
    dag.names,
  );
  return { indeg, ready, order: [...order], popped: order.length ? order[order.length - 1] : -1, released };
}

/**
 * The number of topological orders of the vertices not in `done`, counted by
 * dynamic programming over the sets of vertices already output (n <= 20).
 */
export function countOrders(dag: Dag, done: number[] = []): number {
  const n = dag.names.length;
  if (n > 20) throw new Error("too many vertices to count orders");
  const pred = new Array(n).fill(0);
  for (const [a, b] of dag.edges) pred[b] |= 1 << a;
  const full = (1 << n) - 1;
  const memo = new Map<number, number>();
  const count = (mask: number): number => {
    if (mask === full) return 1;
    const hit = memo.get(mask);
    if (hit !== undefined) return hit;
    let c = 0;
    for (let v = 0; v < n; v++) if (!(mask & (1 << v)) && (pred[v] & mask) === pred[v]) c += count(mask | (1 << v));
    memo.set(mask, c);
    return c;
  };
  return count(done.reduce((m, v) => m | (1 << v), 0));
}

/** Longest path into each vertex, counted in edges (the vertex's level in a layered drawing). */
export function levels(dag: Dag): number[] {
  const order = kahn(dag).states.at(-1)!.order;
  const succ = successors(dag.names.length, dag.edges);
  const lv = new Array(dag.names.length).fill(0);
  for (const v of order) for (const w of succ[v]) lv[w] = Math.max(lv[w], lv[v] + 1);
  return lv;
}

// ---------------------------------------------------------------------------
// List scheduling

export interface Job {
  name: string;
  /** compile, archive, link or other; "phony" runs no command. */
  kind: string;
  /** Duration in milliseconds. */
  ms: number;
  /** Indices of the jobs this one waits for. */
  deps: number[];
}

export type Priority = "manifest" | "chain" | "critical";

function jobSucc(jobs: Job[]): number[][] {
  const succ: number[][] = jobs.map(() => []);
  jobs.forEach((j, v) => j.deps.forEach((u) => succ[u].push(v)));
  return succ;
}

function jobOrder(jobs: Job[]): number[] {
  const succ = jobSucc(jobs);
  const indeg = jobs.map((j) => j.deps.length);
  const stack = jobs.map((_, v) => v).filter((v) => indeg[v] === 0);
  const order: number[] = [];
  while (stack.length) {
    const v = stack.pop()!;
    order.push(v);
    for (const w of succ[v]) if (--indeg[w] === 0) stack.push(w);
  }
  if (order.length !== jobs.length) throw new Error("jobs have a cycle");
  return order;
}

/** The largest total weight on a path from each job to a sink, the job included. */
export function bottomLevel(jobs: Job[], weight: (j: Job) => number): number[] {
  const succ = jobSucc(jobs);
  const bl = new Array(jobs.length).fill(0);
  for (const v of jobOrder(jobs).reverse()) {
    let m = 0;
    for (const w of succ[v]) m = Math.max(m, bl[w]);
    bl[v] = weight(jobs[v]) + m;
  }
  return bl;
}

export interface Stats {
  /** Total work, the sum of durations. */
  W: number;
  /** Critical path, the largest total duration along a chain. */
  L: number;
  /** One critical path, as job indices from first to last. */
  path: number[];
}

export function stats(jobs: Job[]): Stats {
  const bl = bottomLevel(jobs, (j) => j.ms);
  const succ = jobSucc(jobs);
  const W = jobs.reduce((s, j) => s + j.ms, 0);
  const L = Math.max(0, ...bl);
  const path: number[] = [];
  let v = jobs.map((_, i) => i).filter((i) => jobs[i].deps.length === 0).reduce((a, b) => (a < 0 || bl[b] > bl[a] ? b : a), -1);
  while (v >= 0) {
    path.push(v);
    const want = bl[v] - jobs[v].ms;
    v = succ[v].find((w) => bl[w] === want) ?? -1;
  }
  return { W, L, path: path.filter((i) => jobs[i].kind !== "phony") };
}

/** Priority keys, smaller first: [primary, job index]. */
export function priorityKeys(jobs: Job[], priority: Priority): number[] {
  if (priority === "manifest") return jobs.map(() => 0);
  // Ninja 1.12+: each command counts 1 and a phony statement 0
  const bl = priority === "chain" ? bottomLevel(jobs, (j) => (j.kind === "phony" ? 0 : 1)) : bottomLevel(jobs, (j) => j.ms);
  return bl.map((x) => -x);
}

export interface Schedule {
  makespan: number;
  start: number[];
  /** Worker 0..p-1 that ran each job, or -1 for a phony job. */
  lane: number[];
}

/** A binary heap of numbers ordered by a comparison. */
class Heap {
  private a: number[] = [];
  constructor(private less: (x: number, y: number) => boolean) {}
  get size() {
    return this.a.length;
  }
  peek() {
    return this.a[0];
  }
  push(x: number) {
    const a = this.a;
    a.push(x);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(a[i], a[p])) break;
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
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l], a[m])) m = l;
        if (r < a.length && this.less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

export function schedule(jobs: Job[], p: number, priority: Priority): Schedule {
  const n = jobs.length;
  const key = priorityKeys(jobs, priority);
  const succ = jobSucc(jobs);
  const indeg = jobs.map((j) => j.deps.length);
  const ready = new Heap((x, y) => key[x] < key[y] || (key[x] === key[y] && x < y));
  const finish = new Array(n).fill(0);
  const seq = new Array(n).fill(0);
  const running = new Heap((x, y) => finish[x] < finish[y] || (finish[x] === finish[y] && seq[x] < seq[y]));
  const start = new Array(n).fill(0);
  const lane = new Array(n).fill(-1);
  const free: number[] = Array.from({ length: p }, (_, i) => i);
  let t = 0;
  let done = 0;
  let started = 0;
  const release = (v: number) => {
    done++;
    for (const w of succ[v]) if (--indeg[w] === 0) ready.push(w);
  };
  for (let v = 0; v < n; v++) if (indeg[v] === 0) ready.push(v);
  while (done < n) {
    while (ready.size && free.length) {
      const v = ready.pop();
      start[v] = t;
      if (jobs[v].ms === 0) {
        finish[v] = t;
        release(v);
        continue;
      }
      lane[v] = free.shift()!;
      finish[v] = t + jobs[v].ms;
      seq[v] = started++;
      running.push(v);
    }
    if (done === n) break;
    if (!running.size) throw new Error("jobs have a cycle");
    const v = running.pop();
    t = finish[v];
    free.push(lane[v]);
    free.sort((a, b) => a - b);
    release(v);
  }
  return { makespan: t, start, lane };
}

/** Lower bound max(W/p, L) on any schedule and Graham's bound W/p + (1 - 1/p)L on any list schedule. */
export function bounds(s: Stats, p: number): { lower: number; graham: number } {
  return { lower: Math.max(s.W / p, s.L), graham: s.W / p + (1 - 1 / p) * s.L };
}
