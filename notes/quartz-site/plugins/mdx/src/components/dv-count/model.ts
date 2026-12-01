// Distance vector (RIP) for one destination in synchronous rounds, after one
// link fails. No DOM here: render.ts and the tests use it.
//
// Each round stands for one 30 s periodic update. Every router sends its
// current metric to each neighbour, subject to the rule: with split horizon it
// sends nothing to its own next hop, with poisoned reverse it sends 16 there.
// Each router then processes the round's messages in increasing sender index
// with RIP's acceptance rule (RFC 2453 s3.9.2): a message from the current
// next hop is always adopted; one from another neighbour only when strictly
// better. Link cost is 1 and 16 means unreachable. A route that no message
// refreshes for `timeout` rounds (180 s / 30 s = 6) becomes unreachable.
// Unreachable routes keep being advertised at 16.
//
// The Python reference with the same rules is
// content/systems/networks/3-network/routing-experiments/dvsync.py.

export const INF = 16;

export type Rule = "none" | "split" | "poison";

export interface Graph {
  /** Adjacency lists, sorted ascending. */
  adj: number[][];
  dest: number;
  /** The link that fails before round 1. */
  cut: [number, number];
}

export interface Change {
  node: number;
  from: number | null;
  oldMetric: number;
  newMetric: number;
  oldHop: number | null;
  newHop: number | null;
  reason: "cut" | "next-hop" | "better" | "timeout";
}

export interface State {
  metric: number[];
  hop: (number | null)[];
}

export interface Run {
  /** states[0]: converged before the failure; states[1]: just after the cut is detected; states[k + 1]: after round k. */
  states: State[];
  /** changes[k]: what produced states[k] (changes[0] is empty). */
  changes: Change[][];
  /** Rounds until nothing changes any more. */
  rounds: number;
}

/** Shortest hop paths to dest; ties go to the lowest-numbered neighbour. */
export function initial(adj: number[][], dest: number): State {
  const n = adj.length;
  const metric = new Array<number>(n).fill(INF);
  metric[dest] = 0;
  let frontier = [dest];
  while (frontier.length) {
    const next: number[] = [];
    for (const u of frontier) {
      for (const w of adj[u]) {
        if (metric[w] === INF) {
          metric[w] = metric[u] + 1;
          next.push(w);
        }
      }
    }
    frontier = next;
  }
  const hop: (number | null)[] = metric.map((m, v) => {
    if (v === dest || m >= INF) return null;
    return Math.min(...adj[v].filter((w) => metric[w] === m - 1));
  });
  return { metric, hop };
}

const sameState = (a: State, b: State) => a.metric.every((m, i) => m === b.metric[i] && a.hop[i] === b.hop[i]);

export function run(g: Graph, rule: Rule, timeout = 6, maxRounds = 60): Run {
  const [a, b] = g.cut;
  const before = initial(g.adj, g.dest);
  const adj = g.adj.map((ns, v) => ns.filter((w) => !((v === a && w === b) || (v === b && w === a))));
  const n = adj.length;
  let metric = [...before.metric];
  let hop = [...before.hop];
  const cutChanges: Change[] = [];
  for (const [x, y] of [[a, b], [b, a]]) {
    if (hop[x] === y && metric[x] < INF) {
      cutChanges.push({ node: x, from: null, oldMetric: metric[x], newMetric: INF, oldHop: y, newHop: y, reason: "cut" });
      metric[x] = INF;
    }
  }
  const states: State[] = [before, { metric: [...metric], hop: [...hop] }];
  const changes: Change[][] = [[], cutChanges];
  const age = new Array<number>(n).fill(0);
  let rounds = 0;
  for (let r = 1; r <= maxRounds; r++) {
    // messages from the state at the start of the round
    const inbox: [number, number][][] = adj.map(() => []);
    for (let x = 0; x < n; x++) {
      for (const y of adj[x]) {
        if (hop[x] === y && rule === "split") continue;
        inbox[y].push([x, hop[x] === y && rule === "poison" ? INF : metric[x]]);
      }
    }
    const m2 = [...metric];
    const h2 = [...hop];
    const refreshed = new Array<boolean>(n).fill(false);
    const round: Change[] = [];
    for (let y = 0; y < n; y++) {
      if (y === g.dest) continue;
      inbox[y].sort((p, q) => p[0] - q[0]);
      for (const [x, v] of inbox[y]) {
        const m = Math.min(v + 1, INF);
        if (h2[y] === x) {
          if (m < INF) refreshed[y] = true;
          if (m !== m2[y]) {
            round.push({ node: y, from: x, oldMetric: m2[y], newMetric: m, oldHop: h2[y], newHop: x, reason: "next-hop" });
            m2[y] = m;
          }
        } else if (m < m2[y]) {
          round.push({ node: y, from: x, oldMetric: m2[y], newMetric: m, oldHop: h2[y], newHop: x, reason: "better" });
          m2[y] = m;
          h2[y] = x;
          refreshed[y] = true;
        }
      }
    }
    for (let y = 0; y < n; y++) {
      if (y === g.dest || m2[y] >= INF) {
        age[y] = 0;
        continue;
      }
      age[y] = refreshed[y] ? 0 : age[y] + 1;
      if (age[y] >= timeout) {
        round.push({ node: y, from: null, oldMetric: m2[y], newMetric: INF, oldHop: h2[y], newHop: h2[y], reason: "timeout" });
        m2[y] = INF;
        age[y] = 0;
      }
    }
    const next: State = { metric: m2, hop: h2 };
    const quiet = sameState(next, states[states.length - 1]) && age.every((x) => x === 0);
    if (quiet) break;
    metric = m2;
    hop = h2;
    states.push(next);
    changes.push(round);
    rounds = r;
  }
  return { states, changes, rounds };
}

/** Routers whose next-hop pointers (over finite routes) lead back to themselves. */
export function loopAt(g: Graph, s: State): number[] {
  const onLoop = new Set<number>();
  for (let start = 0; start < s.metric.length; start++) {
    const seen: number[] = [];
    let v: number | null = start;
    while (v !== null && v !== g.dest && s.metric[v] < INF && !seen.includes(v)) {
      seen.push(v);
      v = s.hop[v];
    }
    if (v !== null && seen.includes(v)) {
      for (const w of seen.slice(seen.indexOf(v))) onLoop.add(w);
    }
  }
  return [...onLoop].sort((x, y) => x - y);
}

// ------------------------------------------------------------------ presets

export interface Preset {
  id: string;
  names: string[];
  /** Layout in [0, 1] x [0, 1]. */
  xy: [number, number][];
  graph: Graph;
  height: number;
  /** Where each router's metric label sits relative to its circle. */
  labelAt: ("below" | "left")[];
}

/** A — B — C — D: the classic two-router bounce after C–D fails. */
const CHAIN: Preset = {
  id: "chain",
  names: ["A", "B", "C", "D"],
  xy: [[0, 0.5], [1 / 3, 0.5], [2 / 3, 0.5], [1, 0.5]],
  graph: { adj: [[1], [0, 2], [1, 3], [2]], dest: 3, cut: [2, 3] },
  height: 130,
  labelAt: ["below", "below", "below", "below"],
};

/**
 * C is the only way to D; A and B also reach each other. C has index 0, so in
 * round 1 A and B process C's withdrawal before each other's stale routes.
 */
const LOOP: Preset = {
  id: "loop",
  names: ["C", "A", "B", "D"],
  xy: [[0.55, 0.5], [0.12, 0], [0.12, 1], [1, 0.5]],
  graph: { adj: [[1, 2, 3], [0, 2], [0, 1], [0]], dest: 3, cut: [0, 3] },
  height: 210,
  labelAt: ["below", "left", "left", "below"],
};

export const PRESETS: Preset[] = [CHAIN, LOOP];

export function preset(id?: string): Preset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}
