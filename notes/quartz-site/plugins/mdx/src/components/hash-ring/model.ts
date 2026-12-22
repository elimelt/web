// The hash ring figure's logic, free of the DOM so render.ts, client.ts and
// the tests share it. Positions are 32-bit MurmurHash3 values; a key belongs
// to the first server point at or after its position, wrapping past 2^32.
// The figure has two modes. "ring" is consistent hashing: the reader drags
// server points (with one point per server), sets the point count and adds a
// sixth server. "table" splits the same 32-bit space into equal entries and
// looks each entry's owner up in a table that the reader edits.

import data from "../../../../../../content/systems/distributed-systems/scaling/sharding-experiments/figure-data.json";

export const DATA = data as unknown as {
  requests: number;
  keys: number;
  sample: string[];
  top: [string, number][];
  entries: number;
  entryRequests: number[];
  entryKeys: number[];
};

export const NAMES = ["A", "B", "C", "D", "E", "F"];
const SPACE = 2 ** 32;

/** 32-bit MurmurHash3 (x86_32) of a string's UTF-8 bytes. */
export function murmur3(text: string, seed = 0): number {
  const bytes = new TextEncoder().encode(text);
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  let h = seed >>> 0;
  const blocks = bytes.length >> 2;
  for (let i = 0; i < blocks; i++) {
    const j = i * 4;
    let k = bytes[j] | (bytes[j + 1] << 8) | (bytes[j + 2] << 16) | (bytes[j + 3] << 24);
    k = Math.imul(k, c1);
    k = (k << 15) | (k >>> 17);
    k = Math.imul(k, c2);
    h ^= k;
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  let k = 0;
  const tail = blocks * 4;
  switch (bytes.length & 3) {
    case 3:
      k ^= bytes[tail + 2] << 16;
    // falls through
    case 2:
      k ^= bytes[tail + 1] << 8;
    // falls through
    case 1:
      k ^= bytes[tail];
      k = Math.imul(k, c1);
      k = (k << 15) | (k >>> 17);
      k = Math.imul(k, c2);
      h ^= k;
  }
  h ^= bytes.length;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export interface Point {
  pos: number;
  server: number;
}

/** Each server's points, named "A#0", "A#1", ..., hashed with the placement seed, sorted around the ring. */
export function ringPoints(servers: number, points: number, seed: number): Point[] {
  const out: Point[] = [];
  for (let s = 0; s < servers; s++) {
    for (let i = 0; i < points; i++) out.push({ pos: murmur3(`${NAMES[s]}#${i}`, seed), server: s });
  }
  return out.sort((a, b) => a.pos - b.pos || a.server - b.server);
}

/** The server owning a position: the first point at or after it, wrapping around. */
export function ringOwner(ring: Point[], pos: number): number {
  let lo = 0;
  let hi = ring.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ring[mid].pos < pos) lo = mid + 1;
    else hi = mid;
  }
  return ring[lo === ring.length ? 0 : lo].server;
}

/** Arcs of the ring, as fractions of the circle in [0, 1], each with its owner. */
export interface Arc {
  from: number;
  to: number;
  server: number;
}

export function ringArcs(ring: Point[]): Arc[] {
  const arcs: Arc[] = [];
  const last = ring[ring.length - 1];
  // The arc that wraps past zero belongs to the first point.
  arcs.push({ from: 0, to: ring[0].pos / SPACE, server: ring[0].server });
  for (let i = 1; i < ring.length; i++) arcs.push({ from: ring[i - 1].pos / SPACE, to: ring[i].pos / SPACE, server: ring[i].server });
  arcs.push({ from: last.pos / SPACE, to: 1, server: ring[0].server });
  return arcs.filter((a) => a.to > a.from);
}

/** Fraction of the ring each server owns: its load with infinitely many keys. */
export function shares(arcs: Arc[], servers: number): number[] {
  const out = new Array<number>(servers).fill(0);
  for (const a of arcs) out[a.server] += a.to - a.from;
  return out;
}

/** The table's entry for a position: entries split the 32-bit space evenly. */
export const entryOf = (pos: number, entries: number): number => Math.floor((pos * entries) / SPACE);

/** Entries dealt out in turn: A, B, C, ..., A, B, ... */
export const roundRobin = (entries: number, servers: number): number[] => Array.from({ length: entries }, (_, e) => e % servers);

/**
 * A new server joins the table. It takes floor(entries / (servers + 1))
 * entries, one at a time from whichever server holds the most (the first such
 * server on a tie), taking that server's last entry.
 */
export function addToTable(owners: number[], servers: number): number[] {
  const next = owners.slice();
  const held = new Array<number>(servers).fill(0);
  for (const o of owners) held[o]++;
  const take = Math.floor(owners.length / (servers + 1));
  for (let t = 0; t < take; t++) {
    let s = 0;
    for (let i = 1; i < servers; i++) if (held[i] > held[s]) s = i;
    let e = next.length - 1;
    while (next[e] !== s) e--;
    next[e] = servers;
    held[s]--;
  }
  return next;
}

export function loads(owners: number[], weights: number[], servers: number): number[] {
  const out = new Array<number>(servers).fill(0);
  owners.forEach((o, e) => (out[o] += weights[e]));
  return out;
}

export interface Move {
  entry: number;
  from: number;
  to: number;
}

/**
 * One step of targeted rebalancing: move the entry from the busiest server to
 * the idlest that best evens the pair. Only entries lighter than the gap
 * qualify, so every move lowers the spread. Null when no entry qualifies.
 */
export function rebalanceStep(owners: number[], weights: number[], servers: number): Move | null {
  const load = loads(owners, weights, servers);
  let hi = 0;
  let lo = 0;
  for (let s = 1; s < servers; s++) {
    if (load[s] > load[hi]) hi = s;
    if (load[s] < load[lo]) lo = s;
  }
  const gap = load[hi] - load[lo];
  let best = -1;
  for (let e = 0; e < owners.length; e++) {
    if (owners[e] !== hi || !(weights[e] > 0 && weights[e] < gap)) continue;
    if (best < 0 || Math.abs(weights[e] - gap / 2) < Math.abs(weights[best] - gap / 2)) best = e;
  }
  return best < 0 ? null : { entry: best, from: hi, to: lo };
}

export const peak = (values: number[]): number => Math.max(...values) / (values.reduce((a, b) => a + b, 0) / values.length);

// ---- The ring ------------------------------------------------------------

/** Servers on the ring before F joins. */
export const SERVERS = 5;
export const POINT_STEPS = [1, 2, 4, 8, 16, 32, 64, 128, 256];

export interface RingState {
  seed: number;
  points: number;
  /** F, the sixth server, is on the ring. */
  added: boolean;
  /** Positions the reader dragged, by server; used only with one point per server. */
  at: (number | null)[];
}

export const ringInitial = (seed = 0): RingState => ({ seed, points: 1, added: false, at: [] });

/** True when the figure lets the reader drag points: one point per server. */
export const draggable = (s: RingState): boolean => s.points === 1;

/** The ring's points with or without F. With one point each, a dragged server sits where the reader put it. */
export function ringFor(s: RingState, withF = s.added): Point[] {
  const n = SERVERS + (withF ? 1 : 0);
  if (!draggable(s)) return ringPoints(n, s.points, s.seed);
  const out: Point[] = [];
  for (let i = 0; i < n; i++) out.push({ pos: s.at[i] ?? murmur3(`${NAMES[i]}#0`, s.seed), server: i });
  return out.sort((a, b) => a.pos - b.pos || a.server - b.server);
}

/** The mean of the largest of n uniform spacings, as a multiple of 1/n: the harmonic number H_n. */
export const harmonic = (n: number): number => {
  let h = 0;
  for (let i = 1; i <= n; i++) h += 1 / i;
  return h;
};

export type RingAction = { type: "points"; value: number } | { type: "add" } | { type: "reseed" } | { type: "drag"; server: number; pos: number } | { type: "reset" };

export function ringAct(s: RingState, a: RingAction): RingState {
  switch (a.type) {
    case "points":
      return { ...s, points: a.value, at: [] };
    case "add":
      return { ...s, added: !s.added };
    case "reseed":
      return { ...s, seed: s.seed + 1, at: [] };
    case "drag": {
      if (!draggable(s)) return s;
      const at = s.at.slice();
      at[a.server] = ((Math.round(a.pos) % SPACE) + SPACE) % SPACE;
      return { ...s, at };
    }
    case "reset":
      return ringInitial(0);
  }
}

export interface Dot {
  pos: number;
  server: number;
  moved: boolean;
  /** Requests in the trace, for the table mode's hottest keys; 0 otherwise. */
  requests: number;
}

export interface Bar {
  server: number;
  /** The fraction of the whole that the bar shows: ring or requests. */
  share: number;
  detail: string;
}

export interface RingView {
  servers: number;
  arcs: Arc[];
  points: Point[];
  dots: Dot[];
  bars: Bar[];
  /** Keys that changed owner when F joined, and the donors' names. */
  moved: number;
  donors: string[];
  readout: string;
  label: string;
}

const pct = (x: number): string => `${Math.round(x * 100)}%`;
const sub = (n: number): string => String(n).replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]);
const times = (x: number): string => `${x.toFixed(2)}×`;

function list(names: string[]): string {
  if (names.length <= 1) return names.join("");
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const keyPositions = (): number[] => DATA.sample.map((k) => murmur3(k));

export function ringView(s: RingState): RingView {
  const servers = SERVERS + (s.added ? 1 : 0);
  const ring = ringFor(s);
  const arcs = ringArcs(ring);
  const share = shares(arcs, servers);
  const pos = keyPositions();
  const owner = pos.map((p) => ringOwner(ring, p));
  const old = ringFor(s, false);
  const before = s.added ? pos.map((p) => ringOwner(old, p)) : owner;
  const beforeShare = shares(ringArcs(old), SERVERS);
  const counts = new Array<number>(servers).fill(0);
  owner.forEach((o) => counts[o]++);
  const dots = pos.map((p, i) => ({ pos: p, server: owner[i], moved: owner[i] !== before[i], requests: 0 }));
  const bars = share.map((x, i) => ({ server: i, share: x, detail: `${pct(x)} · ${counts[i]} key${counts[i] === 1 ? "" : "s"}` }));
  let busiest = 0;
  share.forEach((x, i) => (x > share[busiest] ? (busiest = i) : 0));
  const fair = 1 / servers;
  const moved = dots.filter((d) => d.moved).length;
  const donors = s.added ? beforeShare.map((x, i) => (x - share[i] > 1e-12 ? NAMES[i] : "")).filter(Boolean) : [];
  const each = s.points === 1 ? "one point each" : `${s.points} points each`;
  let readout = `With ${each}, the busiest server, ${NAMES[busiest]}, owns ${pct(share[busiest])} of the ring, ${times(share[busiest] / fair)} its fair share of ${pct(fair)}.`;
  if (s.points === 1 && !s.added) readout += ` Over random placements of ${servers} servers the busiest averages H${sub(servers)} = ${harmonic(servers).toFixed(2)}× a fair share.`;
  if (s.added) {
    const fairKeys = Math.round(pos.length / servers);
    readout += ` F took ${pct(share[SERVERS])} of the ring ${donors.length === 1 ? `from ${donors[0]} alone` : `from ${list(donors)}`}. ${moved} of the ${pos.length} keys moved, all of them to F; a fair share is ${fairKeys}.`;
  }
  const label = `Hash ring with ${servers} servers and ${s.points} point${s.points === 1 ? "" : "s"} per server. ${readout}`;
  return { servers, arcs, points: ring, dots, bars, moved, donors, readout, label };
}

// ---- The table -----------------------------------------------------------

/** Placement from scratch: entries heaviest first, each to the least loaded server (lowest index on a tie). */
export function placeByLoad(weights: number[], servers: number): number[] {
  const order = weights.map((w, e) => e).sort((a, b) => weights[b] - weights[a] || a - b);
  const load = new Array<number>(servers).fill(0);
  const owners = new Array<number>(weights.length).fill(0);
  for (const e of order) {
    let s = 0;
    for (let i = 1; i < servers; i++) if (load[i] < load[s]) s = i;
    owners[e] = s;
    load[s] += weights[e];
  }
  return owners;
}

export interface TableState {
  servers: number;
  owners: number[];
  /** The entry the reader picked to move, or -1. */
  selected: number;
  /** Entry reassignments so far, and the keys they copied. */
  moves: number;
  copied: number;
  /** Entries the last action moved, to mark them. */
  last: number[];
  note: string;
}

export const tableInitial = (): TableState => ({
  servers: SERVERS,
  owners: roundRobin(DATA.entries, SERVERS),
  selected: -1,
  moves: 0,
  copied: 0,
  last: [],
  note: "Entries dealt out in turn, A, B, C, D, E, A, ...",
});

export type TableAction = { type: "select"; entry: number } | { type: "assign"; server: number } | { type: "add" } | { type: "balance" } | { type: "place" } | { type: "reset" };

/** Moves every entry whose owner differs between the two tables, and counts the keys copied. */
function commit(s: TableState, owners: number[], note: string, servers = s.servers): TableState {
  const changed = owners.map((o, e) => (o !== s.owners[e] ? e : -1)).filter((e) => e >= 0);
  const copied = changed.reduce((n, e) => n + DATA.entryKeys[e], 0);
  return { servers, owners, selected: -1, moves: s.moves + changed.length, copied: s.copied + copied, last: changed, note };
}

/** The next move of incremental balancing, or null when no single move lowers the spread. */
export const nextBalance = (s: TableState): Move | null => rebalanceStep(s.owners, DATA.entryRequests, s.servers);

export function tableAct(s: TableState, a: TableAction): TableState {
  switch (a.type) {
    case "select":
      return { ...s, selected: s.selected === a.entry ? -1 : a.entry };
    case "assign": {
      const e = s.selected;
      if (e < 0 || a.server >= s.servers) return s;
      if (s.owners[e] === a.server) return { ...s, selected: -1 };
      const owners = s.owners.slice();
      owners[e] = a.server;
      return commit(s, owners, `Entry ${e} moved from ${NAMES[s.owners[e]]} to ${NAMES[a.server]}.`);
    }
    case "add": {
      if (s.servers > SERVERS) return s;
      const owners = addToTable(s.owners, s.servers);
      const changed = owners.map((o, e) => (o !== s.owners[e] ? e : -1)).filter((e) => e >= 0);
      return commit(s, owners, `F joined and took ${changed.length} entries, one each from ${list(changed.map((e) => NAMES[s.owners[e]]))}.`, s.servers + 1);
    }
    case "balance": {
      const m = nextBalance(s);
      if (!m) return s;
      const owners = s.owners.slice();
      owners[m.entry] = m.to;
      return commit(s, owners, `Balancing moved entry ${m.entry} from ${NAMES[m.from]}, the busiest server, to ${NAMES[m.to]}, the idlest.`);
    }
    case "place": {
      const owners = placeByLoad(DATA.entryRequests, s.servers);
      const changed = owners.filter((o, e) => o !== s.owners[e]).length;
      return commit(s, owners, `Placing every entry from scratch, heaviest first on the least loaded server, reassigned ${changed} of the ${owners.length} entries.`);
    }
    case "reset":
      return tableInitial();
  }
}

export interface TableView {
  servers: number;
  arcs: Arc[];
  dots: Dot[];
  bars: Bar[];
  peak: number;
  readout: string;
  label: string;
}

export function tableView(s: TableState): TableView {
  const entries = DATA.entries;
  const arcs = s.owners.map((o, e) => ({ from: e / entries, to: (e + 1) / entries, server: o }));
  const dots = DATA.top.map(([k, n]) => {
    const p = murmur3(k);
    const e = entryOf(p, entries);
    return { pos: p, server: s.owners[e], moved: s.last.includes(e), requests: n };
  });
  const load = loads(s.owners, DATA.entryRequests, s.servers);
  const held = new Array<number>(s.servers).fill(0);
  s.owners.forEach((o) => held[o]++);
  const bars = load.map((l, i) => ({ server: i, share: l / DATA.requests, detail: `${pct(l / DATA.requests)} · ${held[i]} entr${held[i] === 1 ? "y" : "ies"}` }));
  const p = peak(load);
  let busiest = 0;
  load.forEach((l, i) => (l > load[busiest] ? (busiest = i) : 0));
  const moved = s.moves
    ? `${s.moves} entr${s.moves === 1 ? "y" : "ies"} moved so far, copying ${s.copied.toLocaleString("en-US")} of the trace's ${DATA.keys.toLocaleString("en-US")} keys (${((100 * s.copied) / DATA.keys).toFixed(1)}%).`
    : "No entry has moved yet.";
  const status = `The busiest server, ${NAMES[busiest]}, serves ${times(p)} the mean request load. ${moved}`;
  const settled = s.moves > 0 && !nextBalance(s) ? " No single move from the busiest to the idlest server lowers the peak further." : "";
  const readout = `${s.note} ${status}${settled}`;
  const label = `Indirection table with ${entries} entries and ${s.servers} servers. ${readout}`;
  return { servers: s.servers, arcs, dots, bars, peak: p, readout, label };
}
