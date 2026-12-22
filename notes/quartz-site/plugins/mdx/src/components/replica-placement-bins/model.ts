// Replica placement over six nodes in two racks, free of the DOM. Twelve
// partitions have three replicas each; a placement maps each of the 36
// replicas to a node or to the tray (-1). For every set of 1, 2 or 3 failed
// nodes the model counts the fully placed partitions that keep fewer than
// two copies (no majority of three) and those that keep none. The test
// checks the enumeration against a separate Python brute force and the
// random placement against its closed form.

export const NODES = 6;
export const PARTS = 12;
export const R = 3;
export const CHIPS = PARTS * R;
export const rackOf = (n: number) => (n < 3 ? 0 : 1);
export const NODE_NAME = ["n1", "n2", "n3", "n4", "n5", "n6"];
export const RACK_NAME = ["A", "B"];

/** placement[c] is the node holding chip c, or -1 for the tray. Chip c is replica c % 3 of partition floor(c / 3). */
export type Placement = number[];

export const partOf = (chip: number) => Math.floor(chip / R);

export function copies(pl: Placement, p: number): number[] {
  return [0, 1, 2].map((r) => pl[p * R + r]);
}

export const complete = (pl: Placement, p: number) => copies(pl, p).every((n) => n >= 0);

export function load(pl: Placement): number[] {
  const out = new Array<number>(NODES).fill(0);
  for (const n of pl) if (n >= 0) out[n]++;
  return out;
}

export interface Violation {
  part: number;
  kind: "node" | "rack";
  /** The node holding two copies, or the rack holding all three. */
  where: number;
}

/** Two copies of one partition on one node, or all three copies in one rack. */
export function violations(pl: Placement): Violation[] {
  const out: Violation[] = [];
  for (let p = 0; p < PARTS; p++) {
    const cs = copies(pl, p).filter((n) => n >= 0);
    const dup = cs.find((n, i) => cs.indexOf(n) !== i);
    if (dup !== undefined) out.push({ part: p, kind: "node", where: dup });
    else if (cs.length === R && cs.every((n) => rackOf(n) === rackOf(cs[0]))) out.push({ part: p, kind: "rack", where: rackOf(cs[0]) });
  }
  return out;
}

export interface Loss {
  /** Fully placed partitions left with fewer than two live copies. */
  majority: number[];
  /** Fully placed partitions left with no live copy. */
  all: number[];
}

export function lossFor(pl: Placement, failed: number[]): Loss {
  const down = new Set(failed);
  const majority: number[] = [];
  const all: number[] = [];
  for (let p = 0; p < PARTS; p++) {
    if (!complete(pl, p)) continue;
    const alive = copies(pl, p).filter((n) => !down.has(n)).length;
    if (alive < 2) majority.push(p);
    if (alive === 0) all.push(p);
  }
  return { majority, all };
}

/** Every k-subset of the nodes, in lexicographic order. */
export function subsets(k: number, n = NODES): number[][] {
  const out: number[][] = [];
  const rec = (start: number, cur: number[]) => {
    if (cur.length === k) {
      out.push([...cur]);
      return;
    }
    for (let i = start; i < n; i++) rec(i + 1, [...cur, i]);
  };
  rec(0, []);
  return out;
}

export interface Row {
  k: number;
  sets: number;
  /** Failure sets in which some partition loses its majority. */
  majoritySets: number;
  /** Failure sets in which some partition loses every copy. */
  allSets: number;
  /** The most partitions that lose their majority in any one set. */
  worst: number;
}

export function failureTable(pl: Placement): Row[] {
  return [1, 2, 3].map((k) => {
    const ss = subsets(k);
    let majoritySets = 0;
    let allSets = 0;
    let worst = 0;
    for (const s of ss) {
      const l = lossFor(pl, s);
      if (l.majority.length) majoritySets++;
      if (l.all.length) allSets++;
      worst = Math.max(worst, l.majority.length);
    }
    return { k, sets: ss.length, majoritySets, allSets, worst };
  });
}

// ---- Placements.

export const tray = (): Placement => new Array<number>(CHIPS).fill(-1);

/** Ring placement: nodes on a ring alternating racks; partition p on three consecutive ring positions. */
export const RING = [0, 3, 1, 4, 2, 5];
export function ring(): Placement {
  const pl = tray();
  for (let p = 0; p < PARTS; p++) for (let r = 0; r < R; r++) pl[p * R + r] = RING[(p + r) % NODES];
  return pl;
}

/** Two copysets, {n1, n2, n4} and {n3, n5, n6}, each holding six partitions. */
export const COPYSETS = [
  [0, 1, 3],
  [2, 4, 5],
];
export function copysets(): Placement {
  const pl = tray();
  for (let p = 0; p < PARTS; p++) for (let r = 0; r < R; r++) pl[p * R + r] = COPYSETS[p % 2][r];
  return pl;
}

/** The 18 rack-aware triples: three distinct nodes not all in one rack. */
export const VALID_TRIPLES = subsets(3).filter((t) => !t.every((n) => rackOf(n) === rackOf(t[0])));

/** Each partition on a uniformly random rack-aware triple, independently. */
export function random(rnd: () => number): Placement {
  const pl = tray();
  for (let p = 0; p < PARTS; p++) {
    const t = VALID_TRIPLES[Math.floor(rnd() * VALID_TRIPLES.length)];
    for (let r = 0; r < R; r++) pl[p * R + r] = t[r];
  }
  return pl;
}

/**
 * Closed form for the random placement: the expected number of node pairs
 * whose failure costs some partition its majority, and of node triples
 * whose failure loses some partition outright. A same-rack pair lies in 3 of
 * the 18 valid triples and a cross-rack pair in 4; a valid triple is chosen
 * by a partition with probability 1/18.
 */
export function randomExpectation(): { pairs: number; triples: number } {
  const T = VALID_TRIPLES.length;
  const pairs = 6 * (1 - ((T - 3) / T) ** PARTS) + 9 * (1 - ((T - 4) / T) ** PARTS);
  const triples = T * (1 - ((T - 1) / T) ** PARTS);
  return { pairs, triples };
}

/** Moves chip c to node n (or -1 for the tray). */
export function move(pl: Placement, c: number, n: number): Placement {
  const out = [...pl];
  out[c] = n;
  return out;
}
