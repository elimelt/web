// The cuckoo graph's model: cuckoo hashing with two tables of M slots and one
// slot per bucket (Pagh and Rodler 2004), and the cuckoo graph, whose vertices
// are the 2M slots and whose edges are the keys, each joining its two
// candidate slots. An insertion succeeds exactly when every connected
// component has no more edges than vertices (at most one cycle). No DOM.

export const M = 64;
/** Placements allowed in one insertion before it is declared failed. */
export const maxMoves = (m: number): number => 8 * m + 2;

const fnv = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
};
const fmix = (h: number): number => {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
};

/** Slot of key in table 0 or 1, as a vertex id: table 0 is 0..m-1, table 1 is m..2m-1. */
export function slotOf(key: string, table: 0 | 1, seed: number, m: number = M): number {
  const h = fmix(fnv(key) ^ Math.imul(seed + 1, 0x9e3779b9) ^ (table ? 0x7f4a7c15 : 0x2545f491));
  return table * m + (h % m);
}

export interface Move {
  key: string;
  /** Vertex the key moved to. */
  to: number;
  /** The key it evicted, if any. */
  evicted: string | null;
}

export interface Table {
  m: number;
  seed: number;
  /** Keys in insertion order: placed and unplaced. */
  keys: string[];
  /** slots[v] is the key in vertex v, or null. */
  slots: (string | null)[];
  /** Keys whose insertion failed and that wait for a rehash or a deletion. */
  unplaced: string[];
}

export const empty = (seed = 1, m: number = M): Table => ({ m, seed, keys: [], slots: new Array(2 * m).fill(null), unplaced: [] });

export const ends = (t: Table, key: string): [number, number] => [slotOf(key, 0, t.seed, t.m), slotOf(key, 1, t.seed, t.m)];

/**
 * Places key by the cuckoo walk: take the slot in table 1, evicting its
 * resident to that key's other slot, and so on. On failure the table is left
 * as it was. Returns the moves made.
 */
function place(t: Table, key: string): { ok: boolean; moves: Move[] } {
  const saved = t.slots.slice();
  const moves: Move[] = [];
  let cur = key;
  let v = slotOf(cur, 0, t.seed, t.m);
  for (let step = 0; step < maxMoves(t.m); step++) {
    const resident = t.slots[v];
    t.slots[v] = cur;
    moves.push({ key: cur, to: v, evicted: resident });
    if (resident === null) return { ok: true, moves };
    // The evicted key goes to its other slot, in the other table.
    cur = resident;
    const [a, b] = ends(t, cur);
    v = v === a ? b : a;
  }
  t.slots = saved;
  return { ok: false, moves };
}

export interface Insert {
  table: Table;
  ok: boolean;
  moves: Move[];
}

export function insert(t0: Table, key: string): Insert {
  if (t0.keys.includes(key)) return { table: t0, ok: true, moves: [] };
  const t: Table = { ...t0, keys: [...t0.keys, key], slots: t0.slots.slice(), unplaced: [...t0.unplaced] };
  const r = place(t, key);
  if (!r.ok) t.unplaced.push(key);
  return { table: t, ok: r.ok, moves: r.moves };
}

/** Removes a key, then retries the unplaced keys in order. */
export function remove(t0: Table, key: string): Table {
  const t: Table = { ...t0, keys: t0.keys.filter((k) => k !== key), slots: t0.slots.map((s) => (s === key ? null : s)), unplaced: [] };
  for (const k of t0.unplaced) if (k !== key && !place(t, k).ok) t.unplaced.push(k);
  return t;
}

/** New hash functions: every key is inserted again, in order, into empty tables. */
export function rehash(t0: Table, seed: number): Table {
  let t = empty(seed, t0.m);
  for (const k of t0.keys) t = insert(t, k).table;
  return t;
}

export type State = "tree" | "cycle" | "over";

export interface Component {
  id: number;
  vertices: number;
  edges: number;
  state: State;
}

/** Connected components of the cuckoo graph over all keys, placed or not. */
export function components(t: Table): { comp: Int32Array; list: Component[] } {
  const n = 2 * t.m;
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const edges: Array<[number, number]> = t.keys.map((k) => ends(t, k));
  for (const [a, b] of edges) parent[find(a)] = find(b);
  const comp = new Int32Array(n);
  const byRoot = new Map<number, Component>();
  for (let v = 0; v < n; v++) {
    const r = find(v);
    comp[v] = r;
    if (!byRoot.has(r)) byRoot.set(r, { id: r, vertices: 0, edges: 0, state: "tree" });
    byRoot.get(r)!.vertices++;
  }
  for (const [a] of edges) byRoot.get(comp[a])!.edges++;
  for (const c of byRoot.values()) c.state = c.edges < c.vertices ? "tree" : c.edges === c.vertices ? "cycle" : "over";
  return { comp, list: [...byRoot.values()] };
}

export const load = (t: Table): number => t.keys.length / (2 * t.m);

/** The figure's opening state: keys k1..kN inserted with seed 1. */
export function opening(n: number, seed = 1, m: number = M): Table {
  let t = empty(seed, m);
  for (let i = 1; i <= n; i++) t = insert(t, `k${i}`).table;
  return t;
}
