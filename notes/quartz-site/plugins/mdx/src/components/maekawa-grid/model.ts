// Maekawa's quorums, free of the DOM: pairwise intersection, message counts,
// and an exhaustive search for a deadlock of the basic voting protocol (no
// INQUIRE or RELINQUISH) when a set of processes request at once.
//
// The search works on vote assignments. Every request is eventually
// delivered, but the network may delay any of them, so whenever a voter is
// free the next vote it casts can go to any requester still waiting for it.
// A requester holding its whole quorum enters, leaves and frees its votes. A
// state with no free voter wanted by a waiting requester, and with
// requesters left, is a deadlock: each waits for a vote another one holds.

export const MIN_N = 3;
export const MAX_N = 9;

/** quorums[i] is the sorted list of voters process i asks. */
export type Quorums = number[][];

export function pairsWithoutCommonVoter(q: Quorums): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < q.length; i++)
    for (let j = i + 1; j < q.length; j++) if (!q[i].some((v) => q[j].includes(v))) out.push([i, j]);
  return out;
}

/** Messages for one entry: request, grant and release to each member other than the process itself. */
export const messages = (q: Quorums, i: number): number => 3 * q[i].filter((v) => v !== i).length;

export interface Grant {
  voter: number;
  to: number;
}

export interface Deadlock {
  /** The votes cast in order, including those of requesters that finished. */
  grants: Grant[];
  /** Requesters that entered and left before the deadlock. */
  done: number[];
  /** Who holds each voter's vote at the deadlock (-1: free). */
  holder: number[];
  /** A cycle of requesters, each waiting for a vote the next one holds, with that voter. */
  cycle: { proc: number; waitsFor: number; voter: number }[];
}

export interface Search {
  deadlock: Deadlock | null;
  /** With `all`, every distinct deadlocked state reached: [holder, sorted done]. */
  all?: [number[], number[]][];
  /** Distinct states visited. */
  states: number;
  /** True when the search stopped at the state limit without an answer. */
  truncated: boolean;
}

export const STATE_LIMIT = 400_000;

/**
 * Depth-first search over vote assignments for the given requesters. Each
 * state is visited once; the first deadlock found is returned with the
 * grants that lead to it. With `all`, the search instead runs to the end and
 * lists every deadlocked state (for the tests).
 */
export function searchDeadlock(q: Quorums, requesters: number[], limit = STATE_LIMIT, all = false): Search {
  const n = q.length;
  const reqs = [...new Set(requesters)].filter((r) => r >= 0 && r < n).sort((a, b) => a - b);
  // A requester with an empty quorum enters at once; it can never be blocked.
  const live = reqs.filter((r) => q[r].length > 0);
  const holder = new Array<number>(n).fill(-1);
  const done = new Set<number>();
  const seen = new Set<string>();
  const grants: Grant[] = [];
  let truncated = false;
  const found: [number[], number[]][] = [];

  const key = () => `${holder.join(",")}|${[...done].sort((a, b) => a - b).join(",")}`;
  const complete = (r: number) => q[r].every((v) => holder[v] === r);

  const dfs = (): Deadlock | null => {
    const k = key();
    if (seen.has(k)) return null;
    if (seen.size >= limit) {
      truncated = true;
      return null;
    }
    seen.add(k);
    const waiting = live.filter((r) => !done.has(r));
    const moves: Grant[] = [];
    for (let v = 0; v < n; v++) {
      if (holder[v] !== -1) continue;
      for (const r of waiting) if (q[r].includes(v)) moves.push({ voter: v, to: r });
    }
    // Try votes that complete no quorum first, so the deadlock found is one
    // reached with as few entries as the search can manage.
    const completes = (g: Grant) => q[g.to].every((v) => v === g.voter || holder[v] === g.to);
    moves.sort((a, b) => Number(completes(a)) - Number(completes(b)));
    if (!moves.length) {
      if (!waiting.length) return null;
      if (all) {
        found.push([[...holder], [...done].sort((a, b) => a - b)]);
        return null;
      }
      return {
        grants: [...grants],
        done: [...done].sort((a, b) => a - b),
        holder: [...holder],
        cycle: findCycle(q, waiting, holder),
      };
    }
    for (const g of moves) {
      holder[g.voter] = g.to;
      grants.push(g);
      let freed: number[] = [];
      if (complete(g.to)) {
        done.add(g.to);
        freed = q[g.to];
        for (const v of freed) holder[v] = -1;
      }
      const found = dfs();
      for (const v of freed) holder[v] = g.to;
      if (freed.length) done.delete(g.to);
      grants.pop();
      holder[g.voter] = -1;
      if (found) return found;
      if (truncated) return null;
    }
    return null;
  };
  const deadlock = dfs();
  return all ? { deadlock: null, all: found, states: seen.size, truncated } : { deadlock, states: seen.size, truncated };
}

/**
 * In a deadlock every waiting requester lacks a vote held by another waiting
 * requester; following "waits for the holder of my lowest missing voter" from
 * any of them must revisit one, and that loop is a cycle of the wait-for graph.
 */
export function findCycle(q: Quorums, waiting: number[], holder: number[]): Deadlock["cycle"] {
  const next = (r: number) => {
    const v = q[r].find((x) => holder[x] !== r)!;
    return { voter: v, to: holder[v] };
  };
  const order: number[] = [];
  let r = waiting[0];
  while (!order.includes(r)) {
    order.push(r);
    r = next(r).to;
  }
  return order.slice(order.indexOf(r)).map((p) => {
    const n = next(p);
    return { proc: p, waitsFor: n.to, voter: n.voter };
  });
}

// ---- Constructions.

/** {i + d mod N} for a difference set D, as in the note (N = 7, D = {0, 1, 3}). */
export const cyclic = (n: number, d: number[]): Quorums =>
  Array.from({ length: n }, (_, i) => [...new Set(d.map((x) => (i + x) % n))].sort((a, b) => a - b));

/** The grid construction: N = k^2 processes in a k x k grid; a quorum is a row plus a column, 2k - 1 voters. */
export function grid(k: number): Quorums {
  const n = k * k;
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / k);
    const col = i % k;
    const s = new Set<number>();
    for (let c = 0; c < k; c++) s.add(row * k + c);
    for (let r = 0; r < k; r++) s.add(r * k + col);
    return [...s].sort((a, b) => a - b);
  });
}

/** Every process asks every process: Ricart and Agrawala's pattern written as quorums. */
export const everyone = (n: number): Quorums => Array.from({ length: n }, () => Array.from({ length: n }, (_, j) => j));

/** Every process asks only process 0: a central coordinator. */
export const coordinator = (n: number): Quorums => Array.from({ length: n }, () => [0]);

export const PRESETS: Record<string, { label: string; make: () => Quorums }> = {
  cyclic7: { label: "N = 7, {i, i+1, i+3}", make: () => cyclic(7, [0, 1, 3]) },
  grid9: { label: "N = 9, row and column", make: () => grid(3) },
  grid4: { label: "N = 4, row and column", make: () => grid(2) },
  coord5: { label: "N = 5, coordinator", make: () => coordinator(5) },
  all5: { label: "N = 5, everyone", make: () => everyone(5) },
};
export const DEFAULT_PRESET = "cyclic7";
