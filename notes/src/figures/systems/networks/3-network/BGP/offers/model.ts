// A small Internet in which every network but one follows the usual rules, and
// the reader decides what that one tells its neighbours. The model finds the
// routes everybody settles on, then sends each network's traffic along them.
//
// Every state the figure can reach was also run on real BGP daemons:
// BGP-experiments/run_offers.py, compared in offers.test.ts.

export type Net = "A" | "E" | "B" | "P" | "you" | "C" | "X" | "Z";
export type Rel = "customer" | "peer" | "provider";
export type Neighbour = "A" | "B" | "P" | "C";
/** Who the reader heard the route from. */
export type Source = "A" | "P" | "C";

/** [provider, customer], then pairs of peers. */
export const SELLS: [Net, Net][] = [["A", "you"], ["B", "you"], ["E", "P"], ["you", "C"], ["A", "X"], ["P", "Z"]];
export const PEERS: [Net, Net][] = [["A", "B"], ["A", "E"], ["B", "E"], ["P", "you"]];
export const NEIGHBOURS: Neighbour[] = ["A", "B", "P", "C"];
/** The network that owns the prefix behind each source. */
export const OWNER: Record<Source, Net> = { A: "X", P: "Z", C: "C" };
/** What each uplink of yours carries, in Gb/s. */
export const UPLINK = 10;

/** Gb/s each network and its other customers send to the prefix. Made up. */
export const DEMAND: Record<Source, Partial<Record<Net, number>>> = {
  A: { A: 30, B: 40, E: 25, P: 6, C: 2 },
  P: { A: 12, B: 16, E: 9, P: 5, C: 1 },
  C: { A: 3, B: 4, E: 2, P: 1 },
};

const NETS: Net[] = ["A", "E", "B", "P", "you", "C", "X", "Z"];
const CLASS: Record<Rel, number> = { customer: 0, peer: 1, provider: 2 };

/** What `other` is to `me`, or null if they have no link. */
export function relation(me: Net, other: Net): Rel | null {
  if (SELLS.some(([p, c]) => p === me && c === other)) return "customer";
  if (SELLS.some(([p, c]) => p === other && c === me)) return "provider";
  if (PEERS.some(([a, b]) => (a === me && b === other) || (a === other && b === me))) return "peer";
  return null;
}

/** The usual rule: pass a route on if the network it came from, or the one it goes to, is a customer. */
export function mayTell(from: Rel | null, to: Rel): boolean {
  return from === null || from === "customer" || to === "customer";
}

/** A route is the list of networks it leads through, the owner last. */
export type Path = Net[];

/** Customers' routes first, then peers', then providers'; among those the shortest. */
export function better(me: Net, a: Path, b: Path): boolean {
  const [ca, cb] = [a, b].map((p) => CLASS[relation(me, p[0])!]);
  return ca !== cb ? ca < cb : a.length !== b.length ? a.length < b.length : a.join() < b.join();
}

export interface Offer {
  from: Net;
  path: Path;
}

export interface World {
  source: Source;
  told: Set<Neighbour>;
  /** The route each network ends up using; null if it has none, [] at the owner. */
  uses: Record<Net, Path | null>;
}

/** Everything `me` is offered, given what the others use. */
export function offers(world: World, me: Net): Path[] {
  return NETS.flatMap((n) => {
    const rel = relation(n, me);
    const theirs = world.uses[n];
    if (!rel || !theirs || theirs.includes(me)) return [];
    const owner = OWNER[world.source];
    if (n === "you") {
      if (!world.told.has(me as Neighbour)) return [];
    } else if (!mayTell(n === owner ? null : relation(n, theirs[0]), rel)) return [];
    return [[n, ...theirs]];
  });
}

/** Lets every network choose again until nobody changes its mind. */
export function settle(source: Source, told: Iterable<Neighbour>): World {
  const world: World = { source, told: new Set(told), uses: Object.fromEntries(NETS.map((n) => [n, null])) as World["uses"] };
  world.told.delete(source);
  world.uses[OWNER[source]] = [];
  for (let round = 0; round < 20; round++) {
    let moved = false;
    for (const me of NETS) {
      if (me === OWNER[source]) continue;
      const best = offers(world, me).reduce<Path | null>((b, p) => (b && !better(me, p, b) ? b : p), null);
      if (best?.join() !== world.uses[me]?.join()) {
        world.uses[me] = best;
        moved = true;
      }
    }
    if (!moved) return world;
  }
  throw new Error("no agreement");
}

export interface Outcome extends World {
  /** Gb/s that enter over each of your links and leave over the source's. */
  enters: Record<Neighbour, number>;
  through: number;
  /** Of that, what a customer pays you for: it comes from one or goes to one. */
  paidFor: number;
  /** Gb/s crossing links you pay a provider for. A unit over two of them counts twice. */
  youPay: number;
}

export function outcome(source: Source, told: Iterable<Neighbour>): Outcome {
  const world = settle(source, told);
  const enters: Record<Neighbour, number> = { A: 0, B: 0, P: 0, C: 0 };
  for (const [net, amount] of Object.entries(DEMAND[source]) as [Net, number][]) {
    const way = [net, ...(world.uses[net] ?? [])];
    const at = way.indexOf("you");
    if (at > 0) enters[way[at - 1] as Neighbour] += amount;
  }
  const through = Object.values(enters).reduce((s, x) => s + x, 0);
  const pays = (n: Neighbour) => relation("you", n) === "provider";
  return {
    ...world,
    enters,
    through,
    paidFor: source === "C" ? through : enters.C,
    youPay: enters.A + enters.B + (pays(source) ? through : 0),
  };
}

/** The neighbours the rule says to tell. */
export const right = (source: Source): Neighbour[] => NEIGHBOURS.filter((n) => n !== source && mayTell(relation("you", source), relation("you", n)!));
