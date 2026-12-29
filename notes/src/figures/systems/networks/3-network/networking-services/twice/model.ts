// One small network carrying three conversations twice: as datagrams and as
// circuits. No DOM. Events are "off R2", "on R2" and "call", which sets up
// again every broken circuit that has a way. The reference is network.py in
// the note's experiments, which forwards real packets through the tables.

export const HOSTS = ["A", "B", "C", "D"] as const;
export const ROUTERS = ["R1", "R2", "R3", "R4"] as const;
export type Host = (typeof HOSTS)[number];
export type Router = (typeof ROUTERS)[number];
export type Node = Host | Router;

export const LINKS: [Node, Node][] = [
  ["A", "R1"], ["B", "R1"], ["R1", "R2"], ["R1", "R3"],
  ["R2", "R4"], ["R3", "R4"], ["R4", "C"], ["R4", "D"],
];
export const FLOWS = ["AC", "BD", "AD"] as const;
export type Flow = (typeof FLOWS)[number];

/** The labels before anything fails; a later setup takes the lowest free one. */
const FIRST: Record<Flow, number[]> = { AC: [3, 12, 5, 7], BD: [3, 5, 12, 2], AD: [4, 8, 3, 7] };

/** A circuit's row: (neighbour, label) in, (neighbour, label) out. */
export interface Row {
  flow: Flow;
  from: Node;
  label: number;
  to: Node;
  next: number;
}
export interface Circuit {
  flow: Flow;
  way: Node[];
  labels: number[];
}
export interface Net {
  on: Set<Router>;
  routes: Record<Router, Map<Host, Node>>;
  rows: Record<Router, Row[]>;
  circuits: Circuit[];
}

export const isRouter = (n: Node): n is Router => n.length === 2;
const near = (n: Node): Node[] => LINKS.flatMap(([a, b]) => (a === n ? [b] : b === n ? [a] : []));
const each = <T>(make: (r: Router) => T): Record<Router, T> => Object.fromEntries(ROUTERS.map((r) => [r, make(r)])) as Record<Router, T>;

/** Fewest hops to a host over the routers that are on; ties go to the lower number. */
function routes(on: Set<Router>): Net["routes"] {
  const out = each(() => new Map<Host, Node>());
  for (const h of HOSTS) {
    const hops = new Map<Node, number>([[h, 0]]);
    const queue: Node[] = [h];
    for (const n of queue)
      for (const m of near(n))
        if (isRouter(m) && on.has(m) && !hops.has(m)) {
          hops.set(m, hops.get(n)! + 1);
          queue.push(m);
        }
    for (const r of ROUTERS) {
      if (!hops.has(r)) continue;
      const by = near(r).filter((m) => hops.get(m) === hops.get(r)! - 1).sort();
      out[r].set(h, by[0]);
    }
  }
  return out;
}

const joins = (c: Circuit, a: Node, b: Node): number => c.way.findIndex((n, i) => (n === a && c.way[i + 1] === b) || (n === b && c.way[i + 1] === a));

function setUp(net: Net, flow: Flow, labels?: number[]): void {
  const middle = (["R2", "R3"] as const).filter((r) => net.on.has(r));
  if (!net.on.has("R1") || !net.on.has("R4") || !middle.length) return;
  const load = (r: Router) => net.circuits.filter((c) => c.way.includes(r)).length;
  const via = middle.reduce((a, b) => (load(b) < load(a) ? b : a));
  const way: Node[] = [flow[0] as Host, "R1", via, "R4", flow[1] as Host];
  const free = (a: Node, b: Node): number => {
    const used = net.circuits.flatMap((c) => (joins(c, a, b) >= 0 ? [c.labels[joins(c, a, b)]] : []));
    let v = 1;
    while (used.includes(v)) v++;
    return v;
  };
  const got = labels ?? way.slice(1).map((n, i) => free(way[i], n));
  net.circuits.push({ flow, way, labels: got });
  for (let i = 1; i < 4; i++) net.rows[way[i] as Router].push({ flow, from: way[i - 1], label: got[i - 1], to: way[i + 1], next: got[i] });
}

export interface Trip {
  /** The host and every router that sent the packet on, and at the end the far host. */
  through: Node[];
  arrives: boolean;
  /** The router that couldn't send it on. */
  stop?: Node;
}

/** The way of a packet on this circuit, by the rows alone. */
export function follow(net: Net, flow: Flow): Trip {
  const c = net.circuits.find((x) => x.flow === flow);
  const through: Node[] = [flow[0] as Host];
  if (!c) return { through, arrives: false, stop: near(through[0])[0] };
  let [from, at, label]: [Node, Node, number] = [c.way[0], c.way[1], c.labels[0]];
  while (isRouter(at)) {
    const row = net.rows[at].find((r) => r.from === from && r.label === label);
    if (!row) return { through, arrives: false, stop: at };
    through.push(at);
    [from, at, label] = [at, row.to, row.next];
  }
  return { through: [...through, at], arrives: at === flow[1] };
}

/** The same for a datagram of this conversation, by destination alone. */
export function route(net: Net, flow: Flow): Trip {
  const through: Node[] = [flow[0] as Host];
  let at: Node = near(flow[0] as Host)[0];
  while (isRouter(at)) {
    const to: Node | undefined = net.on.has(at) ? net.routes[at].get(flow[1] as Host) : undefined;
    if (!to) return { through, arrives: false, stop: at };
    through.push(at);
    at = to;
  }
  return { through: [...through, at], arrives: true };
}

export function start(): Net {
  const on = new Set<Router>(ROUTERS);
  const net: Net = { on, routes: routes(on), rows: each(() => []), circuits: [] };
  for (const f of FLOWS) setUp(net, f, FIRST[f]);
  return net;
}

export type Event = `off ${Router}` | `on ${Router}` | "call";

export function step(before: Net, event: Event): Net {
  const net: Net = { on: new Set(before.on), routes: before.routes, rows: each((r) => [...before.rows[r]]), circuits: [...before.circuits] };
  const r = event.slice(-2) as Router;
  if (event === "call") {
    const broken = FLOWS.filter((f) => !follow(before, f).arrives);
    net.circuits = net.circuits.filter((c) => !broken.includes(c.flow));
    for (const s of ROUTERS) net.rows[s] = net.rows[s].filter((x) => !broken.includes(x.flow));
    for (const f of broken) setUp(net, f);
  } else if (event.startsWith("off")) {
    net.on.delete(r);
    net.rows[r] = [];
  } else net.on.add(r);
  net.routes = routes(net.on);
  return net;
}

export const parse = (script: string): Event[] => script.split(",").map((s) => s.trim()).filter(Boolean) as Event[];
export const play = (script: string): Net => parse(script).reduce(step, start());

/** Datagram rows at r that are new or point elsewhere than before. */
export const rerouted = (before: Net, now: Net, r: Router): Host[] => (now.on.has(r) ? [...now.routes[r]].filter(([h, to]) => !before.on.has(r) || before.routes[r].get(h) !== to).map(([h]) => h) : []);
/** Datagram rows at r that are gone, though r is on. */
export const dropped = (before: Net, now: Net, r: Router): Host[] => (now.on.has(r) && before.on.has(r) ? [...before.routes[r].keys()].filter((h) => !now.routes[r].has(h)) : []);
/** Circuit rows at r that the last step wrote, also where the same labels were free again: step() keeps the rows it leaves alone. */
export const added = (before: Net, now: Net, r: Router): Row[] => now.rows[r].filter((x) => !before.rows[r].includes(x));
/** Circuit rows of conversations that no longer get through. */
export const stale = (net: Net, r: Router): Row[] => net.rows[r].filter((x) => !follow(net, x.flow).arrives);
export const count = (net: Net): { routes: number; rows: number } => ({
  routes: ROUTERS.reduce((s, r) => s + net.routes[r].size, 0),
  rows: ROUTERS.reduce((s, r) => s + net.rows[r].length, 0),
});
