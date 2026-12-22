// The false-sharing layout's model: five 8-byte fields placed in 8-byte slots
// on three 64-byte cache lines, and two threads that run an update loop over
// them. Each iteration of thread A does lock xadd on a.cnt and a.sum and
// loads limit; thread B does the same with b.cnt and b.sum. The threads take
// turns in runs whose lengths are drawn from the run lengths measured when two
// threads incremented one counter. Each line has its own MESI state in each
// core, and every access is classified as an L1 hit, a transfer from the other
// core (an ownership transfer for a write, a forwarded read for a load), a fill
// from the shared cache, or a cold miss.

import { mulberry32 } from "../../shared/random";
import { HANDOFF_NS, L3_NS, LOAD_HIT_NS, LOAD_MEMORY_NS, RMW_HIT_NS, RMW_MEMORY_NS, RUN_SHARE } from "./data";

export type Thread = 0 | 1;
export type Mesi = "M" | "E" | "S" | "I";
export type Kind = "hit" | "transfer" | "fill" | "cold";

export interface FieldDef {
  id: string;
  /** Thread that writes it, or "both" for a field both threads read. */
  owner: Thread | "both";
  op: "rmw" | "load";
}

export const FIELDS: FieldDef[] = [
  { id: "a.cnt", owner: 0, op: "rmw" },
  { id: "a.sum", owner: 0, op: "rmw" },
  { id: "b.cnt", owner: 1, op: "rmw" },
  { id: "b.sum", owner: 1, op: "rmw" },
  { id: "limit", owner: "both", op: "load" },
];

export const SLOT_BYTES = 8;
export const LINE_BYTES = 64;
export const PER_LINE = LINE_BYTES / SLOT_BYTES;
export const LINES = 3;
export const SLOTS = PER_LINE * LINES;
export const ITERS = 1000;
export const SEED = 7;

/** Slot index of each field, in FIELDS order. */
export type Layout = number[];

/** Both structs packed together, as `struct { long cnt, sum; } c[2]; long limit;` would lay them out. */
export const PACKED: Layout = [0, 1, 2, 3, 4];

export const lineOf = (slot: number): number => Math.floor(slot / PER_LINE);

/** One access to one line by core c; returns the line's new states and what the access cost. */
export function access(state: [Mesi, Mesi], c: Thread, op: "load" | "rmw"): { state: [Mesi, Mesi]; kind: Kind } {
  const o = (1 - c) as Thread;
  const s: [Mesi, Mesi] = [state[0], state[1]];
  if (op === "load") {
    if (s[c] !== "I") return { state: s, kind: "hit" };
    if (s[o] === "M" || s[o] === "E") {
      s[o] = "S";
      s[c] = "S";
      return { state: s, kind: "transfer" };
    }
    if (s[o] === "S") {
      s[c] = "S";
      return { state: s, kind: "fill" };
    }
    s[c] = "E";
    return { state: s, kind: "cold" };
  }
  if (s[c] === "M" || s[c] === "E") {
    s[c] = "M";
    return { state: s, kind: "hit" };
  }
  const had = s[o] !== "I";
  const wasShared = s[c] === "S";
  s[o] = "I";
  s[c] = "M";
  // an upgrade from S with no other copy needs no data and invalidates nothing
  return { state: s, kind: had ? "transfer" : wasShared ? "hit" : "cold" };
}

/** The measured latency charged for one access of each kind. */
export function cost(kind: Kind, op: "load" | "rmw"): number {
  if (kind === "hit") return op === "rmw" ? RMW_HIT_NS : LOAD_HIT_NS;
  if (kind === "transfer") return HANDOFF_NS;
  if (kind === "fill") return L3_NS;
  return op === "rmw" ? RMW_MEMORY_NS : LOAD_MEMORY_NS;
}

export interface Run {
  thread: Thread;
  len: number;
}

/** Alternating runs with measured lengths until each thread has `iters` iterations. */
export function runs(seed = SEED, iters = ITERS): Run[] {
  const rand = mulberry32(seed);
  const cum: number[] = [];
  RUN_SHARE.reduce((a, x, i) => ((cum[i] = a + x), a + x), 0);
  const total = cum[cum.length - 1];
  const left = [iters, iters];
  const out: Run[] = [];
  let t: Thread = 0;
  while (left[0] > 0 || left[1] > 0) {
    if (left[t] > 0) {
      const u = rand() * total;
      let len = cum.findIndex((c) => u < c) + 1 || RUN_SHARE.length;
      len = Math.min(len, left[t]);
      out.push({ thread: t, len });
      left[t] -= len;
    }
    t = (1 - t) as Thread;
  }
  return out;
}

export interface LineStats {
  transfers: number;
  writeTransfers: number;
  readTransfers: number;
  fills: number;
  cold: number;
  /** Which threads write a field on this line, and whether limit is here. */
  writers: Thread[];
  hasLimit: boolean;
}

export interface Result {
  lines: LineStats[];
  transfers: number;
  /** Transfers per iteration of one thread (both threads' transfers over both threads' counted iterations). */
  perIter: number;
  /** Estimated ns per iteration of one thread: each access at its measured latency, summed. */
  nsPerIter: number;
  /** The same loop's cost when every access hits. */
  hitNsPerIter: number;
}

export function validLayout(layout: Layout): boolean {
  return layout.length === FIELDS.length && new Set(layout).size === layout.length && layout.every((s) => Number.isInteger(s) && s >= 0 && s < SLOTS);
}

export function simulate(layout: Layout, rs: Run[] = runs()): Result {
  const states: [Mesi, Mesi][] = Array.from({ length: LINES }, () => ["I", "I"]);
  const lines: LineStats[] = Array.from({ length: LINES }, () => ({ transfers: 0, writeTransfers: 0, readTransfers: 0, fills: 0, cold: 0, writers: [], hasLimit: false }));
  FIELDS.forEach((f, i) => {
    const L = lines[lineOf(layout[i])];
    if (f.owner === "both") L.hasLimit = true;
    else if (!L.writers.includes(f.owner)) L.writers.push(f.owner);
  });
  const ops: Record<Thread, { line: number; op: "load" | "rmw" }[]> = { 0: [], 1: [] };
  FIELDS.forEach((f, i) => {
    for (const t of [0, 1] as Thread[]) if (f.owner === t || f.owner === "both") ops[t].push({ line: lineOf(layout[i]), op: f.op });
  });
  // writes first, then the read of limit, as in `a.cnt++; a.sum += n; if (a.sum > limit) ...`
  for (const t of [0, 1] as Thread[]) ops[t].sort((x, y) => (x.op === y.op ? 0 : x.op === "rmw" ? -1 : 1));
  let ns = 0;
  // the first run of each thread is warm-up: its cold misses and the first
  // transfers that set up each line's sharing are not counted
  rs.forEach((r, n) => {
    const warm = n < 2;
    for (let k = 0; k < r.len; k++) {
      for (const a of ops[r.thread]) {
        const res = access(states[a.line], r.thread, a.op);
        states[a.line] = res.state;
        if (warm) continue;
        const L = lines[a.line];
        ns += cost(res.kind, a.op);
        if (res.kind === "transfer") {
          L.transfers++;
          if (a.op === "rmw") L.writeTransfers++;
          else L.readTransfers++;
        } else if (res.kind === "fill") L.fills++;
        else if (res.kind === "cold") L.cold++;
      }
    }
  });
  const counted = rs.slice(2).reduce((a, r) => a + r.len, 0);
  const transfers = lines.reduce((a, L) => a + L.transfers, 0);
  return { lines, transfers, perIter: transfers / counted, nsPerIter: ns / counted, hitNsPerIter: 2 * RMW_HIT_NS + LOAD_HIT_NS };
}

/** Moves field i to slot s, swapping with whatever field is there. */
export function move(layout: Layout, i: number, s: number): Layout {
  if (s < 0 || s >= SLOTS) return layout;
  const out = [...layout];
  const j = out.indexOf(s);
  if (j >= 0) out[j] = out[i];
  out[i] = s;
  return out;
}

export function parseLayout(v: unknown): Layout {
  if (typeof v === "string") {
    const l = v.split(/[ ,]+/).filter(Boolean).map(Number);
    if (validLayout(l)) return l;
  }
  return [...PACKED];
}
