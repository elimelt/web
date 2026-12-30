// Event-driven simulation of BGP for one prefix. No DOM here: render.ts and
// the tests use it.
//
// Each network is one BGP speaker. On every UPDATE it stores the route it was
// told, chooses again and works out what each neighbour should now hear. A
// changed route is sent at once, or, while the MinRouteAdvertisementInterval
// (MRAI) timer for that neighbour runs, when the timer expires. Messages on one
// session arrive in order, each after a seeded delay of 5 to 25 ms.
//
// Choice: highest LOCAL_PREF (customer 200, peer 150, provider 100 under "gr";
// all 100 under "plain"), then the shortest path, then the oldest route
// (RFC 5004), then the lowest neighbour number. A path that holds the
// receiver's own number is neither sent to it nor used by it.
//
// The Python reference with the same rules, written separately, is
// BGP-experiments/bgpsim.py.

/** Mulberry32: a 32-bit generator that repeats exactly from its seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Kind = "peer" | "p2c";
export type Policy = "plain" | "gr";
export type Rel = "customer" | "peer" | "provider";
export type Path = number[];

export interface Topo {
  nodes: number[];
  /** [a, b, "p2c"] makes a the provider of b. */
  edges: [number, number, Kind][];
  origin: number;
}

export const LP: Record<Rel, number> = { customer: 200, peer: 150, provider: 100 };
export const D_MIN = 0.005;
export const D_SPAN = 0.02;

export interface InFlight {
  from: number;
  to: number;
  route: Path | null;
}

export interface RibEntry {
  from: number;
  route: Path | null;
  t: number;
}

export interface Snapshot {
  /** Time in seconds since the origin's change. */
  t: number;
  /** Best AS path per AS (index into topo.nodes); [] at the origin, null if none. */
  best: (Path | null)[];
  /** Neighbor the best route came from (null for none or own). */
  via: (number | null)[];
  /** Adj-RIB-In per AS, one entry per neighbor in ascending order. */
  ribIn: RibEntry[][];
  inFlight: InFlight[];
  /** [as, neighbor] pairs whose changed route waits for the MRAI timer. */
  held: [number, number][];
  sent: number;
  withdrawals: number;
}

export interface Step {
  kind: "start" | "origin" | "msg" | "timer";
  from: number | null;
  to: number | null;
  route: Path | null;
  /** The receiving AS's best path before and after (msg steps). */
  before: Path | null;
  after: Path | null;
  snap: Snapshot;
}

export interface Run {
  steps: Step[];
  sent: number;
  withdrawals: number;
  /** Time of the last delivered UPDATE, in seconds. */
  settle: number;
}

const samePath = (a: Path | null, b: Path | null) =>
  a === null || b === null ? a === b : a.length === b.length && a.every((x, i) => x === b[i]);

export function relTable(topo: Topo): Map<number, Map<number, Rel>> {
  const rel = new Map<number, Map<number, Rel>>();
  for (const n of topo.nodes) rel.set(n, new Map());
  for (const [a, b, kind] of topo.edges) {
    if (kind === "peer") {
      rel.get(a)!.set(b, "peer");
      rel.get(b)!.set(a, "peer");
    } else {
      rel.get(a)!.set(b, "customer");
      rel.get(b)!.set(a, "provider");
    }
  }
  return rel;
}

interface QItem {
  t: number;
  seq: number;
  kind: "msg" | "timer";
  from: number;
  to: number;
  route: Path | null;
}

export class Sim {
  topo: Topo;
  policy: Policy;
  mrai: number;
  rng: () => number;
  rel: Map<number, Map<number, Rel>>;
  nbrs = new Map<number, number[]>();
  ribIn = new Map<number, Map<number, { route: Path | null; t: number }>>();
  ribOut = new Map<number, Map<number, Path | null>>();
  timer = new Map<number, Map<number, number | null>>();
  best = new Map<number, { path: Path; from: number | null } | null>();
  own = false;
  queue: QItem[] = [];
  seq = 0;
  now = 0;
  lastArrival = new Map<string, number>();
  sent = 0;
  withdrawals = 0;
  lastDelivery = 0;

  constructor(topo: Topo, policy: Policy, mrai: number, seed: number) {
    this.topo = topo;
    this.policy = policy;
    this.mrai = mrai;
    this.rng = mulberry32(seed);
    this.rel = relTable(topo);
    for (const n of topo.nodes) {
      const ns = [...this.rel.get(n)!.keys()].sort((x, y) => x - y);
      this.nbrs.set(n, ns);
      this.ribIn.set(n, new Map());
      this.ribOut.set(n, new Map(ns.map((m) => [m, null])));
      this.timer.set(n, new Map(ns.map((m) => [m, null])));
      this.best.set(n, null);
    }
  }

  relOf(me: number, n: number): Rel {
    return this.rel.get(me)!.get(n)!;
  }

  lp(me: number, n: number): number {
    return this.policy === "gr" ? LP[this.relOf(me, n)] : 100;
  }

  decide(me: number): { path: Path; from: number | null } | null {
    if (me === this.topo.origin && this.own) return { path: [], from: null };
    let pick: { key: [number, number, number, number]; path: Path; from: number } | null = null;
    for (const [n, { route, t }] of this.ribIn.get(me)!) {
      if (route === null || route.includes(me)) continue;
      const key: [number, number, number, number] = [-this.lp(me, n), route.length, t, n];
      if (pick === null || lexLess(key, pick.key)) pick = { key, path: route, from: n };
    }
    return pick ? { path: pick.path, from: pick.from } : null;
  }

  exportTo(me: number, m: number): Path | null {
    const b = this.best.get(me)!;
    if (b === null) return null;
    if (b.from !== null && this.policy === "gr" && this.relOf(me, b.from) !== "customer" && this.relOf(me, m) !== "customer") return null;
    const out = [me, ...b.path];
    return out.includes(m) ? null : out;
  }

  push(item: Omit<QItem, "seq">): void {
    this.queue.push({ ...item, seq: this.seq++ });
  }

  pop(): QItem | undefined {
    if (!this.queue.length) return undefined;
    let k = 0;
    for (let i = 1; i < this.queue.length; i++) {
      const a = this.queue[i];
      const b = this.queue[k];
      if (a.t < b.t || (a.t === b.t && a.seq < b.seq)) k = i;
    }
    return this.queue.splice(k, 1)[0];
  }

  send(me: number, m: number, route: Path | null): void {
    this.ribOut.get(me)!.set(m, route);
    this.sent++;
    if (route === null) this.withdrawals++;
    const d = D_MIN + D_SPAN * this.rng();
    const key = `${me}>${m}`;
    const t = Math.max(this.now + d, this.lastArrival.get(key) ?? 0);
    this.lastArrival.set(key, t);
    this.push({ t, kind: "msg", from: me, to: m, route });
    if (this.mrai > 0) {
      this.timer.get(me)!.set(m, this.now + this.mrai);
      this.push({ t: this.now + this.mrai, kind: "timer", from: me, to: m, route: null });
    }
  }

  refresh(me: number): void {
    this.best.set(me, this.decide(me));
    for (const m of this.nbrs.get(me)!) {
      const want = this.exportTo(me, m);
      if (samePath(want, this.ribOut.get(me)!.get(m)!)) continue;
      if (this.timer.get(me)!.get(m) !== null) continue;
      this.send(me, m, want);
    }
  }

  originate(on: boolean): void {
    this.own = on;
    this.refresh(this.topo.origin);
  }

  /** Processes one queued event; returns what happened, or null when idle. */
  step(): Omit<Step, "snap" | "before" | "after"> & { before?: Path | null; after?: Path | null } | null {
    for (;;) {
      const e = this.pop();
      if (!e) return null;
      this.now = e.t;
      if (e.kind === "msg") {
        const before = this.best.get(e.to)!;
        this.ribIn.get(e.to)!.set(e.from, { route: e.route, t: e.t });
        this.refresh(e.to);
        this.lastDelivery = e.t;
        const after = this.best.get(e.to)!;
        return { kind: "msg", from: e.from, to: e.to, route: e.route, before: before?.path ?? null, after: after?.path ?? null };
      }
      const timers = this.timer.get(e.from)!;
      if (timers.get(e.to) !== e.t) continue;
      timers.set(e.to, null);
      const want = this.exportTo(e.from, e.to);
      if (!samePath(want, this.ribOut.get(e.from)!.get(e.to)!)) {
        this.send(e.from, e.to, want);
        return { kind: "timer", from: e.from, to: e.to, route: want };
      }
    }
  }

  /** After quiescence, restart the clock at 0, keeping the order of route ages. */
  resetClock(): void {
    const t0 = this.now;
    this.now = 0;
    this.lastArrival.clear();
    this.sent = 0;
    this.withdrawals = 0;
    this.lastDelivery = 0;
    for (const rib of this.ribIn.values()) {
      for (const [n, e] of rib) rib.set(n, { route: e.route, t: e.t - t0 });
    }
  }

  snapshot(): Snapshot {
    const nodes = this.topo.nodes;
    const held: [number, number][] = [];
    for (const n of nodes) {
      for (const m of this.nbrs.get(n)!) {
        if (this.timer.get(n)!.get(m) !== null && !samePath(this.exportTo(n, m), this.ribOut.get(n)!.get(m)!)) held.push([n, m]);
      }
    }
    return {
      t: this.now,
      best: nodes.map((n) => this.best.get(n)?.path.slice() ?? null),
      via: nodes.map((n) => this.best.get(n)?.from ?? null),
      ribIn: nodes.map((n) =>
        this.nbrs.get(n)!.map((m) => {
          const e = this.ribIn.get(n)!.get(m);
          return { from: m, route: e ? e.route : null, t: e ? e.t : 0 };
        }),
      ),
      inFlight: this.queue
        .filter((q) => q.kind === "msg")
        .sort((a, b) => a.t - b.t || a.seq - b.seq)
        .map((q) => ({ from: q.from, to: q.to, route: q.route })),
      held,
      sent: this.sent,
      withdrawals: this.withdrawals,
    };
  }
}

function lexLess(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
}

export type Event = "withdraw" | "announce";

/** Runs the scenario and records a snapshot after every event that did something. */
export function simulate(topo: Topo, policy: Policy, event: Event, mrai: number, seed: number, limit = 5000): Run {
  const sim = new Sim(topo, policy, mrai, seed);
  if (event === "withdraw") {
    sim.originate(true);
    for (let i = 0; sim.step(); i++) if (i > limit) throw new Error("did not converge");
    sim.resetClock();
  }
  const steps: Step[] = [{ kind: "start", from: null, to: null, route: null, before: null, after: null, snap: sim.snapshot() }];
  sim.originate(event === "announce");
  steps.push({ kind: "origin", from: topo.origin, to: null, route: event === "announce" ? [topo.origin] : null, before: null, after: null, snap: sim.snapshot() });
  for (let i = 0; ; i++) {
    if (i > limit) throw new Error("did not converge");
    const r = sim.step();
    if (!r) break;
    steps.push({ kind: r.kind, from: r.from, to: r.to, route: r.route, before: r.before ?? null, after: r.after ?? null, snap: sim.snapshot() });
  }
  return { steps, sent: sim.sent, withdrawals: sim.withdrawals, settle: sim.lastDelivery };
}



export function clique(n: number): Topo {
  const nodes = Array.from({ length: n }, (_, i) => i + 1);
  const edges: [number, number, Kind][] = [];
  for (const a of nodes) for (const b of nodes) if (a < b) edges.push([a, b, "peer"]);
  return { nodes, edges, origin: n };
}

export const GAO: Topo = {
  nodes: [1, 2, 3, 4, 5, 6, 7, 8],
  edges: [
    [1, 2, "peer"], [1, 3, "peer"], [2, 3, "peer"],
    [1, 4, "p2c"], [2, 4, "p2c"], [2, 5, "p2c"], [3, 5, "p2c"],
    [4, 5, "peer"],
    [3, 6, "p2c"], [1, 8, "p2c"],
    [4, 7, "p2c"], [5, 7, "p2c"],
  ],
  origin: 7,
};

/** What one network holds to be its route, from `from` to `to` (seconds after the withdrawal). */
export interface Belief {
  from: number;
  to: number;
  /** Networks on the way, the owner left out; null once it has given up. */
  via: number[] | null;
}

export interface Hunt {
  lanes: { net: number; beliefs: Belief[] }[];
  messages: number;
  settle: number;
}

/** Everything the networks go on believing after the owner of a prefix withdraws it. */
export function hunt(others: number, rule: boolean, seed: number): Hunt {
  const topo = clique(others + 1);
  const run = simulate(topo, rule ? "gr" : "plain", "withdraw", 0, seed);
  const lanes = topo.nodes.slice(0, -1).map((net, i) => {
    const beliefs: Belief[] = [];
    for (const { snap } of run.steps) {
      const best = snap.best[i];
      const via = best && best.slice(0, -1);
      const last = beliefs.at(-1);
      if (last && samePath(last.via, via)) continue;
      if (last) last.to = snap.t;
      beliefs.push({ from: snap.t, to: Infinity, via });
    }
    return { net, beliefs };
  });
  return { lanes, messages: run.sent, settle: run.settle };
}
