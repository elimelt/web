// Four replicated sets run side by side on the same operations: Dynamo-style
// union of visible items, the 2P-set, the LWW-element-set and the OR-set
// (Shapiro et al. 2011, Specifications 11, 12 and 15). State-based: a merge
// takes another replica's whole state and joins it into this one. Free of the
// DOM, so the build, the browser and the tests compute the same sets.

export const REPLICAS = ["A", "B", "C"] as const;
export type Rid = 0 | 1 | 2;
export const ELEMENTS = ["milk", "eggs", "bread"] as const;
export type Design = "union" | "twoP" | "lww" | "or";
export const DESIGNS: Design[] = ["union", "twoP", "lww", "or"];

export interface Replica {
  /** Visible items; merge is plain union, as Dynamo reconciles carts. */
  union: string[];
  /** 2P-set: added and removed (tombstone) sets. */
  twoP: { added: string[]; removed: string[] };
  /**
   * LWW-element-set: the (element, timestamp) pairs of the add-set and the
   * remove-set. Timestamps come from this replica's own counter, which merges
   * do not advance, like an unsynchronized clock, so two replicas can stamp the
   * same value.
   */
  lww: { adds: [string, number][]; removes: [string, number][] };
  clock: number;
  /** OR-set: (element, tag) pairs added, and the pairs removed. */
  or: { adds: [string, string][]; removed: [string, string][] };
  /** Count of OR-set adds made here, for fresh tags A1, A2, ... */
  tags: number;
}

export type World = Replica[];

export const emptyReplica = (): Replica => ({
  union: [],
  twoP: { added: [], removed: [] },
  lww: { adds: [], removes: [] },
  clock: 0,
  or: { adds: [], removed: [] },
  tags: 0,
});

export const emptyWorld = (): World => REPLICAS.map(emptyReplica);

const uniq = <T>(xs: T[], key: (x: T) => string): T[] => {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
const pairKey = (p: [string, number | string]) => `${p[0]}\u0000${p[1]}`;
const sortPairs = <T extends [string, number | string]>(xs: T[]): T[] =>
  [...xs].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : String(a[1]).localeCompare(String(b[1]), "en", { numeric: true })));
const sortStr = (xs: string[]) => [...xs].sort();

// ---- Queries.

export function has(r: Replica, d: Design, e: string): boolean {
  switch (d) {
    case "union":
      return r.union.includes(e);
    case "twoP":
      return r.twoP.added.includes(e) && !r.twoP.removed.includes(e);
    case "lww": {
      // Present if some add of e has no remove of e with a higher timestamp.
      const adds = r.lww.adds.filter((p) => p[0] === e).map((p) => p[1]);
      const rems = r.lww.removes.filter((p) => p[0] === e).map((p) => p[1]);
      return adds.some((t) => !rems.some((u) => u > t));
    }
    case "or":
      return r.or.adds.some((p) => p[0] === e && !r.or.removed.some((q) => q[0] === p[0] && q[1] === p[1]));
  }
}

export const value = (r: Replica, d: Design): string[] => ELEMENTS.filter((e) => has(r, d, e));

/** The newest add and remove timestamps of e, which decide its LWW membership. */
export function lwwStamps(r: Replica, e: string): { add: number | null; rem: number | null } {
  const top = (xs: [string, number][]) => xs.filter((p) => p[0] === e).reduce<number | null>((m, p) => (m === null || p[1] > m ? p[1] : m), null);
  return { add: top(r.lww.adds), rem: top(r.lww.removes) };
}

/** OR-set tags of e that are live, and how many of its tags are tombstoned. */
export function orTags(r: Replica, e: string): { live: string[]; dead: number } {
  const dead = r.or.removed.filter((p) => p[0] === e).map((p) => p[1]);
  const live = r.or.adds.filter((p) => p[0] === e && !dead.includes(p[1])).map((p) => p[1]);
  return { live, dead: dead.length };
}

// ---- Updates. Each returns a new world and, per design, whether it changed anything.

export type Effect = Record<Design, boolean>;

export function add(w: World, at: Rid, e: string): { world: World; effect: Effect } {
  const before = w[at];
  const r = clone(before);
  r.union = uniq([...r.union, e], (x) => x);
  r.twoP.added = uniq([...r.twoP.added, e], (x) => x);
  r.clock += 1;
  r.lww.adds = uniq([...r.lww.adds, [e, r.clock]], pairKey);
  r.tags += 1;
  r.or.adds = [...r.or.adds, [e, `${REPLICAS[at]}${r.tags}`]];
  return { world: w.map((x, i) => (i === at ? r : x)), effect: effectOf(before, r, e) };
}

/**
 * Remove e at a replica. The 2P-set and the OR-set remove only what this
 * replica observes (Shapiro's precondition lookup(e)); the LWW-element-set
 * always records a remove stamped with the replica's clock.
 */
export function remove(w: World, at: Rid, e: string): { world: World; effect: Effect } {
  const before = w[at];
  const r = clone(before);
  r.union = r.union.filter((x) => x !== e);
  if (has(before, "twoP", e)) r.twoP.removed = uniq([...r.twoP.removed, e], (x) => x);
  r.clock += 1;
  r.lww.removes = uniq([...r.lww.removes, [e, r.clock]], pairKey);
  const seen = r.or.adds.filter((p) => p[0] === e);
  r.or.removed = uniq([...r.or.removed, ...seen], pairKey);
  return { world: w.map((x, i) => (i === at ? r : x)), effect: effectOf(before, r, e) };
}

/** Replica `to` receives `from`'s whole state and joins it into its own. */
export function merge(w: World, from: Rid, to: Rid): World {
  return w.map((x, i) => (i === to ? join(x, w[from]) : x));
}

/** The join of two states, per design. The LWW clock and tag counter stay local. */
export function join(a: Replica, b: Replica): Replica {
  return {
    union: sortStr(uniq([...a.union, ...b.union], (x) => x)),
    twoP: {
      added: sortStr(uniq([...a.twoP.added, ...b.twoP.added], (x) => x)),
      removed: sortStr(uniq([...a.twoP.removed, ...b.twoP.removed], (x) => x)),
    },
    lww: {
      adds: sortPairs(uniq([...a.lww.adds, ...b.lww.adds], pairKey)),
      removes: sortPairs(uniq([...a.lww.removes, ...b.lww.removes], pairKey)),
    },
    clock: a.clock,
    or: {
      adds: sortPairs(uniq([...a.or.adds, ...b.or.adds], pairKey)),
      removed: sortPairs(uniq([...a.or.removed, ...b.or.removed], pairKey)),
    },
    tags: a.tags,
  };
}

/** The replicated part of a state, for comparing replicas (clock and tag counters are local). */
export function shared(r: Replica, d: Design): string {
  switch (d) {
    case "union":
      return JSON.stringify(sortStr(r.union));
    case "twoP":
      return JSON.stringify([sortStr(r.twoP.added), sortStr(r.twoP.removed)]);
    case "lww":
      return JSON.stringify([sortPairs(r.lww.adds), sortPairs(r.lww.removes)]);
    case "or":
      return JSON.stringify([sortPairs(r.or.adds), sortPairs(r.or.removed)]);
  }
}

function clone(r: Replica): Replica {
  return {
    union: [...r.union],
    twoP: { added: [...r.twoP.added], removed: [...r.twoP.removed] },
    lww: { adds: r.lww.adds.map((p) => [...p] as [string, number]), removes: r.lww.removes.map((p) => [...p] as [string, number]) },
    clock: r.clock,
    or: { adds: r.or.adds.map((p) => [...p] as [string, string]), removed: r.or.removed.map((p) => [...p] as [string, string]) },
    tags: r.tags,
  };
}

const effectOf = (a: Replica, b: Replica, e: string): Effect =>
  Object.fromEntries(DESIGNS.map((d) => [d, has(a, d, e) !== has(b, d, e)])) as Effect;

// ---- Scripts: a list of actions the figure replays to rebuild its state.

export type Action = { kind: "add" | "remove"; at: Rid; e: string } | { kind: "merge"; from: Rid; to: Rid };

export function run(actions: Action[]): World {
  let w = emptyWorld();
  for (const a of actions) {
    if (a.kind === "merge") w = merge(w, a.from, a.to);
    else w = (a.kind === "add" ? add : remove)(w, a.at, a.e).world;
  }
  return w;
}

/** Whether every replica shows the same set, per design. */
export const agree = (w: World, d: Design): boolean => w.every((r) => value(r, d).join() === value(w[0], d).join());

/**
 * Dynamo's shopping cart case (DeCandia et al. 2007, section 4.4): a cart is
 * copied to B, A removes milk while B, not having seen the remove, adds
 * bread, and the two versions are reconciled. Union brings milk back.
 */
export const DYNAMO: Action[] = [
  { kind: "add", at: 0, e: "milk" },
  { kind: "add", at: 0, e: "eggs" },
  { kind: "merge", from: 0, to: 1 },
  { kind: "remove", at: 0, e: "milk" },
  { kind: "add", at: 1, e: "bread" },
  { kind: "merge", from: 1, to: 0 },
  { kind: "merge", from: 0, to: 1 },
];
