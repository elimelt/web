// One network, one destination, two protocols, in lock step. No DOM here.
//
// The network is Abilene as the Internet Topology Zoo records it for February
// 2005: 11 routers, 14 links. Every link costs 1, as in RIP.
//
// A history is a list of links to toggle. Each toggle is played out until
// nothing changes before the next one starts; the last one is what is shown.
//
// Distance vector: RIP's rules (RFC 2453 s3.9.2). In every round each router
// sends its cost to every neighbour, subject to the rule: split horizon sends
// nothing to the route's own next hop, poisoned reverse sends 16 there. What
// arrives is taken in order of sender. The current next hop is always
// believed, another neighbour only if strictly cheaper. Six rounds without a
// refresh (180 s / 30 s) make a route unreachable.
//
// Link state: a router whose link changed issues a new report (its neighbours,
// with a higher sequence number). A report a router had not seen goes on to
// every neighbour but the one it came from. When a link comes up its ends also
// swap everything they hold. A link counts only if both ends report it
// (RFC 2328 s16.1). Routes are shortest paths on the router's own map.

export const INF = 16;
export const TIMEOUT = 6;
const LIMIT = 80;

export type Rule = "none" | "split" | "poison";

export const NAMES = ["Seattle", "Sunnyvale", "Los Angeles", "Denver", "Kansas City", "Houston", "Atlanta", "Indianapolis", "Chicago", "Washington", "New York"];
export const LINKS: [number, number][] = [[0, 1], [0, 3], [1, 2], [1, 3], [2, 5], [3, 4], [4, 5], [4, 7], [5, 6], [6, 9], [6, 7], [7, 8], [8, 10], [9, 10]];
export const DEST = 10;
/** Chicago – New York, and Washington – New York. */
export const CHI_NYC = 12;
export const WAS_NYC = 13;

export interface Routes {
  /** Cost to DEST; INF is no route. */
  cost: number[];
  hop: (number | null)[];
}

export interface Net {
  n: number;
  links: [number, number][];
  dest: number;
}

export const ABILENE: Net = { n: NAMES.length, links: LINKS, dest: DEST };

export function neighbours(net: Net, down: ReadonlySet<number>): number[][] {
  const adj: number[][] = Array.from({ length: net.n }, () => []);
  net.links.forEach(([a, b], i) => {
    if (down.has(i)) return;
    adj[a].push(b);
    adj[b].push(a);
  });
  return adj.map((l) => l.sort((x, y) => x - y));
}

/** Hop counts and lowest-numbered next hops towards dest. */
export function shortest(adj: number[][], dest: number): Routes {
  const cost = new Array<number>(adj.length).fill(INF);
  cost[dest] = 0;
  const queue = [dest];
  for (const u of queue) {
    for (const w of adj[u]) {
      if (cost[w] < INF || cost[u] + 1 >= INF) continue;
      cost[w] = cost[u] + 1;
      queue.push(w);
    }
  }
  const hop = cost.map((c, v) => (v === dest || c >= INF ? null : (adj[v].find((w) => cost[w] === c - 1) ?? null)));
  return { cost, hop };
}

// -------------------------------------------------------- distance vector

interface Vector extends Routes {
  age: number[];
}

function vectorRound(adj: number[][], dest: number, s: Vector, rule: Rule): Vector {
  const cost = [...s.cost];
  const hop = [...s.hop];
  const fresh = new Array<boolean>(adj.length).fill(false);
  for (let y = 0; y < adj.length; y++) {
    if (y === dest) continue;
    for (const x of adj[y]) {
      const through = s.hop[x] === y;
      if (through && rule === "split") continue;
      const m = Math.min((through && rule === "poison" ? INF : s.cost[x]) + 1, INF);
      if (hop[y] === x) {
        cost[y] = m;
        if (m < INF) fresh[y] = true;
      } else if (m < cost[y]) {
        cost[y] = m;
        hop[y] = x;
        fresh[y] = true;
      }
    }
  }
  const age = s.age.map((a, v) => (v === dest || cost[v] >= INF || fresh[v] ? 0 : a + 1));
  age.forEach((a, v) => {
    if (a < TIMEOUT) return;
    cost[v] = INF;
    age[v] = 0;
  });
  return { cost, hop, age };
}

const same = (a: Routes, b: Routes): boolean => a.cost.every((c, i) => c === b.cost[i] && a.hop[i] === b.hop[i]);

/** The states from the moment the link changes to the last change. */
function vectorEvent(net: Net, before: Vector, down: Set<number>, link: number, rule: Rule): Vector[] {
  const adj = neighbours(net, down);
  const start: Vector = { cost: [...before.cost], hop: [...before.hop], age: before.age.map(() => 0) };
  if (down.has(link)) {
    const [a, b] = net.links[link];
    for (const [x, y] of [[a, b], [b, a]]) if (start.hop[x] === y) start.cost[x] = INF;
  }
  const states = [start];
  let last = 0;
  for (let r = 1; r <= LIMIT && r - last <= TIMEOUT + 1; r++) {
    states.push(vectorRound(adj, net.dest, states[r - 1], rule));
    if (!same(states[r], states[r - 1])) last = r;
  }
  return states.slice(0, last + 1);
}

// ------------------------------------------------------------- link state

interface Report {
  seq: number;
  to: number[];
}
type Map1 = Report[];

/** Routes to dest as router v computes them from the reports it holds. */
export function fromMap(net: Net, map: Map1): Routes {
  const adj = map.map((r, v) => r.to.filter((w) => map[w].to.includes(v)));
  return shortest(adj, net.dest);
}

interface Flood {
  maps: Map1[];
  /** Routers that had taken in something of this change by now. */
  told: boolean[];
}

function floodEvent(net: Net, before: Map1[], down: Set<number>, link: number): Flood[] {
  const adj = neighbours(net, down);
  const maps = before.map((m) => [...m]);
  const told = new Array<boolean>(net.n).fill(false);
  let wave: { to: number; from: number; origin: number; report: Report }[] = [];
  const pass = (v: number, except: number, origin: number, report: Report) => {
    for (const w of adj[v]) if (w !== except) wave.push({ to: w, from: v, origin, report });
  };
  const ends = net.links[link];
  for (const v of ends) {
    maps[v][v] = { seq: maps[v][v].seq + 1, to: adj[v] };
    told[v] = true;
  }
  for (const v of ends) {
    pass(v, -1, v, maps[v][v]);
    if (!down.has(link)) {
      const other = ends[0] === v ? ends[1] : ends[0];
      maps[v].forEach((report, origin) => origin !== v && wave.push({ to: other, from: v, origin, report }));
    }
  }
  const states: Flood[] = [{ maps: maps.map((m) => [...m]), told: [...told] }];
  while (wave.length) {
    const arriving = wave;
    wave = [];
    let news = false;
    for (const { to, from, origin, report } of arriving) {
      if (maps[to][origin].seq >= report.seq) continue;
      maps[to][origin] = report;
      told[to] = true;
      news = true;
      pass(to, from, origin, report);
    }
    if (news) states.push({ maps: maps.map((m) => [...m]), told: [...told] });
  }
  return states;
}

// ---------------------------------------------------------------- history

/** What happens to a packet for dest that a router sends right now. */
export type Fate = "arrives" | "loops" | "dropped" | "no route";

export function fates(adj: number[][], dest: number, r: Routes): Fate[] {
  return r.cost.map((c, v) => {
    if (v === dest) return "arrives";
    if (c >= INF) return "no route";
    const seen = new Set<number>();
    let at = v;
    while (!seen.has(at)) {
      seen.add(at);
      if (at === dest) return "arrives";
      const next = r.hop[at];
      if (r.cost[at] >= INF || next === null || !adj[at].includes(next)) return "dropped";
      at = next;
    }
    return "loops";
  });
}

export interface Moment extends Routes {
  fate: Fate[];
  told?: boolean[];
}

export interface Story {
  down: number[];
  /** The link that changed last. */
  link: number;
  vector: Moment[];
  flood: Moment[];
}

export function play(net: Net, toggles: number[], rule: Rule): Story {
  let down = new Set<number>();
  const first = neighbours(net, down);
  let vector: Vector[] = [{ ...shortest(first, net.dest), age: new Array(net.n).fill(0) }];
  let flood: Flood[] = [{ maps: Array.from({ length: net.n }, () => first.map((to) => ({ seq: 1, to }))), told: [] }];
  for (const link of toggles) {
    down = new Set(down);
    if (!down.delete(link)) down.add(link);
    vector = vectorEvent(net, vector[vector.length - 1], down, link, rule);
    flood = floodEvent(net, flood[flood.length - 1].maps, down, link);
  }
  const adj = neighbours(net, down);
  const moment = (r: Routes, told?: boolean[]): Moment => ({ cost: r.cost, hop: r.hop, fate: fates(adj, net.dest, r), told });
  return {
    down: [...down].sort((a, b) => a - b),
    link: toggles[toggles.length - 1],
    vector: vector.map((v) => moment(v)),
    flood: flood.map(({ maps, told }) => {
      const own = maps.map((m) => fromMap(net, m));
      return moment({ cost: own.map((r, v) => r.cost[v]), hop: own.map((r, v) => r.hop[v]) }, told);
    }),
  };
}
