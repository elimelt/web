// The Dynamo versioning figure's model: three coordinators, a network
// partition between them, and shopping-cart writes, each a read of the
// coordinator's versions followed by a put with their merged context
// (section 4.4 of the paper). Versions carry Dynamo's vector clocks of
// (node, counter) pairs, each pair with the time its node last updated it, and
// a clock longer than the limit loses its oldest pairs. A node keeps the
// versions no other version it holds dominates. Simplified: every node in the
// coordinator's side of the partition stores each new version at once, and
// nodes on one side exchange versions when the partition changes.
//
// State is a pure function of the operations and the clock limit, so changing
// the limit replays the same history.

export const NODES = ["Sx", "Sy", "Sz"] as const;
export const ITEMS = ["book", "pen", "mug", "lamp"] as const;

export interface Pair {
  node: number;
  counter: number;
  /** Operation index at which the node last updated this pair. */
  ts: number;
}
export type Clock = Pair[];

export type Op = { kind: "write"; node: number; item: string; add: boolean } | { kind: "split"; at: number };

export interface Version {
  id: number;
  coord: number;
  clock: Clock;
  items: string[];
  /** The versions whose context the write carried. */
  parents: number[];
  /** Pairs dropped by truncation when the version was made. */
  dropped: Pair[];
}

export interface World {
  versions: Version[];
  /** Version ids each node holds, oldest first. */
  held: number[][];
  /** Divider position: 0 or 3 means no partition; 1 splits Sx | Sy Sz; 2 splits Sx Sy | Sz. */
  split: number;
  limit: number;
  /** Versions discarded at some node by a version that does not descend from them. */
  lost: { victim: number; by: number }[];
}

export const counterOf = (c: Clock, node: number): number => c.find((p) => p.node === node)?.counter ?? 0;

/** a ≤ b: every counter in a is at most the corresponding counter in b. */
export function leq(a: Clock, b: Clock): boolean {
  return a.every((p) => p.counter <= counterOf(b, p.node));
}

export function mergeClocks(clocks: Clock[]): Clock {
  const out = new Map<number, Pair>();
  for (const c of clocks) {
    for (const p of c) {
      const q = out.get(p.node);
      if (!q || p.counter > q.counter || (p.counter === q.counter && p.ts > q.ts)) out.set(p.node, { ...p });
    }
  }
  return [...out.values()].sort((x, y) => x.node - y.node);
}

export const sideOf = (split: number, node: number): number => (split > 0 && split < NODES.length && node >= split ? 1 : 0);
export const reachable = (split: number, a: number, b: number): boolean => sideOf(split, a) === sideOf(split, b);

/** Ancestors of a version (not including itself), by the parent links. */
export function ancestors(versions: Version[], id: number): Set<number> {
  const out = new Set<number>();
  const stack = [...versions[id].parents];
  while (stack.length) {
    const v = stack.pop()!;
    if (out.has(v)) continue;
    out.add(v);
    stack.push(...versions[v].parents);
  }
  return out;
}

function store(world: World, node: number, id: number) {
  const vs = world.versions;
  const held = world.held[node];
  if (held.includes(id)) return;
  const v = vs[id];
  const over = held.find((h) => leq(v.clock, vs[h].clock));
  if (over !== undefined) {
    if (!ancestors(vs, over).has(id)) world.lost.push({ victim: id, by: over });
    return;
  }
  const keep: number[] = [];
  for (const h of held) {
    if (leq(vs[h].clock, v.clock)) {
      if (!ancestors(vs, id).has(h)) world.lost.push({ victim: h, by: id });
    } else keep.push(h);
  }
  keep.push(id);
  world.held[node] = keep;
}

export interface Read {
  siblings: number[];
  context: Clock;
  items: string[];
}

export function readAt(world: World, node: number): Read {
  const siblings = [...world.held[node]].sort((a, b) => a - b);
  const vs = siblings.map((id) => world.versions[id]);
  const items = ITEMS.filter((i) => vs.some((v) => v.items.includes(i)));
  return { siblings, context: mergeClocks(vs.map((v) => v.clock)), items };
}

export function simulate(ops: Op[], limit: number): World {
  const world: World = { versions: [], held: NODES.map(() => []), split: 0, limit, lost: [] };
  ops.forEach((op, t) => {
    if (op.kind === "split") {
      world.split = op.at;
      // Nodes on one side exchange what they hold.
      for (let side = 0; side < 2; side++) {
        const members = NODES.map((_, n) => n).filter((n) => sideOf(world.split, n) === side);
        const all = [...new Set(members.flatMap((n) => world.held[n]))].sort((a, b) => a - b);
        for (const n of members) for (const id of all) store(world, n, id);
      }
      return;
    }
    const read = readAt(world, op.node);
    const items = op.add ? [...new Set([...read.items, op.item])] : read.items.filter((i) => i !== op.item);
    const counter = counterOf(read.context, op.node) + 1;
    let clock: Clock = [...read.context.filter((p) => p.node !== op.node), { node: op.node, counter, ts: t }].sort((a, b) => a.node - b.node);
    const dropped: Pair[] = [];
    while (clock.length > limit) {
      const oldest = clock.reduce((a, b) => (b.ts < a.ts || (b.ts === a.ts && b.node < a.node) ? b : a));
      dropped.push(oldest);
      clock = clock.filter((p) => p !== oldest);
    }
    const id = world.versions.length;
    world.versions.push({ id, coord: op.node, clock, items: ITEMS.filter((i) => items.includes(i)), parents: [...read.siblings], dropped });
    for (let n = 0; n < NODES.length; n++) if (reachable(world.split, op.node, n)) store(world, n, id);
  });
  return world;
}

/** Pairs of versions held together at a node although one descends from the other. */
export function falseSiblings(world: World): { node: number; older: number; newer: number }[] {
  const out: { node: number; older: number; newer: number }[] = [];
  world.held.forEach((held, node) => {
    for (const a of held) for (const b of held) if (a !== b && ancestors(world.versions, b).has(a)) out.push({ node, older: a, newer: b });
  });
  return out;
}

/**
 * Items a read at the node returns although a sibling's history removed them:
 * the sibling lacks the item and one of its ancestors had it.
 */
export function resurfaced(world: World, node: number): { item: string; removedIn: number }[] {
  const read = readAt(world, node);
  const out: { item: string; removedIn: number }[] = [];
  for (const item of read.items) {
    for (const s of read.siblings) {
      const v = world.versions[s];
      if (v.items.includes(item)) continue;
      if ([...ancestors(world.versions, s)].some((a) => world.versions[a].items.includes(item))) {
        out.push({ item, removedIn: s });
        break;
      }
    }
  }
  return out;
}

export const clockText = (c: Clock): string => `[${c.map((p) => `(${NODES[p.node]}, ${p.counter})`).join(", ")}]`;
export const clockShort = (c: Clock): string => c.map((p) => `${NODES[p.node]}:${p.counter}`).join(" ");

/** The note's starting history: D1 and D2 written through Sx, then Sz cut off. */
export const START_OPS: Op[] = [
  { kind: "write", node: 0, item: "book", add: true },
  { kind: "write", node: 0, item: "pen", add: true },
  { kind: "split", at: 2 },
];
export const MAX_VERSIONS = 14;
