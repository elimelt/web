// Unit-time simulation of randomized work stealing on the fib(n) fork-join
// DAG. It mirrors content/.../work-stealing-lab/ws_sim.py step for step (same
// worker order, same mulberry32 draws), and the test compares the two.
//
// fib(k) with k < 2 is a leaf (one unit). fib(k) with k >= 2 is a spawn node
// (one unit) that pushes fib(k-1) on the bottom of the worker's deque and
// continues with fib(k-2); its join node (one unit) runs on whichever worker
// finishes the second child. Each tick a worker runs its assigned node, or
// pops its own deque's bottom and runs that, or spends the tick on one steal
// attempt at a uniformly random other worker (taking the victim's top task to
// run next tick). Every worker-tick is one unit of work or one attempt, so
// P * T_P = T1 + attempts.

import { mulberry32 } from "../../shared/random";

/** What one worker did in one tick. */
export type Cell =
  | { kind: "work"; label: string } // ran a node: "fib(k)" or "join(k)"
  | { kind: "stole"; victim: number; k: number } // successful steal of fib(k)
  | { kind: "miss"; victim: number }; // attempt found the victim's deque empty

export interface Tick {
  cells: Cell[];
  /** Each worker's deque after the tick, top first, as the k of each fib(k). */
  deques: number[][];
}

export interface Run {
  n: number;
  P: number;
  seed: number;
  T: number;
  work: number;
  attempts: number;
  steals: number;
  peakDeque: number;
  ticks: Tick[];
}

type Node = { call: number; parent: number } | { join: number };

/** T1 and T_inf of the fib(n) DAG in closed form. */
export function dagSize(n: number): { T1: number; Tinf: number } {
  const F = [0, 1];
  while (F.length <= n + 2) F.push(F[F.length - 1] + F[F.length - 2]);
  return { T1: 3 * F[n + 1] - 2, Tinf: n >= 1 ? 2 * n - 1 : 1 };
}

export function simulate(n: number, P: number, seed: number, record = true): Run {
  const rand = mulberry32(seed);
  const joins: { pending: number; parent: number; k: number }[] = [];
  const deques: { call: number; parent: number }[][] = Array.from({ length: P }, () => []);
  const assigned: (Node | null)[] = Array.from({ length: P }, () => null);
  let work = 0;
  let attempts = 0;
  let steals = 0;
  let peakDeque = 0;
  let t = 0;
  let done = false;
  const ticks: Tick[] = [];
  assigned[0] = { call: n, parent: -1 };

  // A child of join j finished: "root" if it was the root, the join node if
  // it is now ready, otherwise null.
  const finish = (j: number): Node | "root" | null => {
    if (j < 0) return "root";
    if (--joins[j].pending === 0) return { join: j };
    return null;
  };

  while (!done) {
    t++;
    const cells: Cell[] = [];
    for (let w = 0; w < P; w++) {
      let node = assigned[w];
      if (node === null && deques[w].length) node = deques[w].pop()!;
      if (node === null) {
        attempts++;
        if (P > 1) {
          let v = Math.floor(rand() * (P - 1));
          if (v >= w) v++;
          if (deques[v].length) {
            const task = deques[v].shift()!;
            assigned[w] = task;
            steals++;
            cells.push({ kind: "stole", victim: v, k: task.call });
            continue;
          }
          cells.push({ kind: "miss", victim: v });
        } else cells.push({ kind: "miss", victim: -1 });
        continue;
      }
      work++;
      assigned[w] = null;
      let next: Node | "root" | null;
      if ("call" in node) {
        const k = node.call;
        cells.push({ kind: "work", label: `fib(${k})` });
        if (k < 2) next = finish(node.parent);
        else {
          joins.push({ pending: 2, parent: node.parent, k });
          const j = joins.length - 1;
          deques[w].push({ call: k - 1, parent: j });
          next = { call: k - 2, parent: j };
        }
      } else {
        const J = joins[node.join];
        cells.push({ kind: "work", label: `join(${J.k})` });
        next = finish(J.parent);
      }
      if (next === "root") done = true;
      else if (next !== null) assigned[w] = next;
      peakDeque = Math.max(peakDeque, deques[w].length);
    }
    if (record) ticks.push({ cells, deques: deques.map((q) => q.map((x) => x.call)) });
  }
  return { n, P, seed, T: t, work, attempts, steals, peakDeque, ticks };
}
