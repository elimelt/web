// MESI simulation of per-core counters laid out in memory at a given stride,
// run on one access order for two layouts at once: packed (stride 8, every
// counter in one 64-byte line) and padded (stride 64, a line per counter).
// Each core owns one 8-byte counter. Core 0 always writes its counter; the
// other cores write theirs, or only read them. Accesses run one at a time,
// with no store buffer, so every write needs the line in Modified state
// before it completes. No DOM access, so render.ts and the tests can run it.

export type State = "M" | "E" | "S" | "I";
export type Role = "write" | "read";
export const LINE = 64;
export const WORD = 8;
export const PACKED = 8;
export const PADDED = 64;
export const THREADS = [2, 4] as const;
export type Threads = (typeof THREADS)[number];

export type Source = "hit" | "upgrade" | "memory" | "core";

export interface Event {
  core: number;
  op: Role;
  line: number;
  source: Source;
  /** The core whose Modified copy supplied the data, when source is "core". */
  from: number;
  /** Copies in other cores invalidated by this access. */
  invalidated: number[];
}

export interface Machine {
  stride: number;
  roles: Role[];
  lines: number;
  /** state[core][line] */
  state: State[][];
  /** Each core's counter value, as the program sees it. */
  value: number[];
  trace: Event[];
}

export interface Config {
  threads: Threads;
  /** Cores 1 and up only read their counters; core 0 writes. */
  readers: boolean;
}

export const rolesOf = (c: Config): Role[] =>
  Array.from({ length: c.threads }, (_, k) => (k > 0 && c.readers ? "read" : "write"));

export const offsetOf = (stride: number, core: number): number => core * stride;
export const lineOf = (stride: number, core: number): number => Math.floor(offsetOf(stride, core) / LINE);

export function machine(stride: number, roles: Role[]): Machine {
  const n = roles.length;
  const lines = lineOf(stride, n - 1) + 1;
  return {
    stride,
    roles: roles.slice(),
    lines,
    state: Array.from({ length: n }, () => Array<State>(lines).fill("I")),
    value: Array(n).fill(0),
    trace: [],
  };
}

/** Core `c` performs its role's access on its own counter. */
export function step(m: Machine, c: number): Event {
  const line = lineOf(m.stride, c);
  const op = m.roles[c];
  const st = m.state;
  const others = st.map((_, k) => k).filter((k) => k !== c);
  const owner = others.find((k) => st[k][line] === "M" || st[k][line] === "E") ?? -1;
  const ownerWasM = owner >= 0 && st[owner][line] === "M";
  const ev: Event = { core: c, op, line, source: "hit", from: -1, invalidated: [] };
  const mine = st[c][line];

  if (op === "read") {
    if (mine === "I") {
      if (owner >= 0) {
        // A Modified or Exclusive copy elsewhere drops to Shared; a Modified
        // one supplies the data (a HITM on Intel).
        ev.source = ownerWasM ? "core" : "memory";
        ev.from = ownerWasM ? owner : -1;
        st[owner][line] = "S";
        st[c][line] = "S";
      } else {
        ev.source = "memory";
        st[c][line] = others.some((k) => st[k][line] === "S") ? "S" : "E";
      }
    }
  } else {
    if (mine === "E") st[c][line] = "M";
    else if (mine !== "M") {
      if (mine === "S") ev.source = "upgrade";
      else if (ownerWasM) {
        ev.source = "core";
        ev.from = owner;
      } else ev.source = "memory";
      for (const k of others) {
        if (st[k][line] !== "I") {
          ev.invalidated.push(k);
          st[k][line] = "I";
        }
      }
      st[c][line] = "M";
    }
    m.value[c] += 1;
  }
  m.trace.push(ev);
  return ev;
}

export function run(stride: number, roles: Role[], schedule: number[]): Machine {
  const m = machine(stride, roles);
  for (const c of schedule) step(m, c);
  return m;
}

/** The same access order on both layouts. Accesses by cores beyond the thread count are dropped. */
export function both(c: Config, schedule: number[]): { packed: Machine; padded: Machine; schedule: number[] } {
  const s = schedule.filter((k) => Number.isInteger(k) && k >= 0 && k < c.threads);
  const roles = rolesOf(c);
  return { packed: run(PACKED, roles, s), padded: run(PADDED, roles, s), schedule: s };
}

export interface Tally {
  accesses: number;
  hits: number;
  fromCore: number;
  invalidations: number;
}

export function tally(m: Machine): Tally {
  const t: Tally = { accesses: m.trace.length, hits: 0, fromCore: 0, invalidations: 0 };
  for (const e of m.trace) {
    if (e.source === "hit") t.hits++;
    if (e.source === "core") t.fromCore++;
    t.invalidations += e.invalidated.length;
  }
  return t;
}

// Medians of five runs from false_sharing_results.json beside the note
// (systems/performance/microbenchmarks). The test checks every value here
// against that file. Thread t runs pinned to vCPU t, so core k is vCPU k.

/** One-way handoff of a line between two vCPUs, ns. */
export const HANDOFF: Record<string, number> = {
  "0-1": 91.56,
  "0-2": 116.31,
  "0-3": 118.47,
  "1-2": 90.57,
  "1-3": 102.97,
  "2-3": 103.25,
};

/** Wall time per increment, ns, for atomic increments at a stride. */
export const ATOMIC: Record<Threads, { packed: number; padded: number }> = {
  2: { packed: 49.787, padded: 5.8938 },
  4: { packed: 135.65, padded: 6.2565 },
};

/** The reader benchmark: core 0's volatile increments and the other cores' loads, ns each. */
export const READER: Record<Threads, { packed: { writer: number; readers: number }; padded: { writer: number; readers: number } }> = {
  2: { packed: { writer: 0.5408, readers: 0.7579 }, padded: { writer: 0.3396, readers: 0.3297 } },
  4: { packed: { writer: 0.4403, readers: 0.7237 }, padded: { writer: 0.2684, readers: 0.3082 } },
};

export const handoff = (a: number, b: number): number => HANDOFF[a < b ? `${a}-${b}` : `${b}-${a}`];

export interface Estimate {
  /** Increments counted (first-touch misses from memory are left out). */
  counted: number;
  /** Estimated time per increment per thread, ns, for the slowest line. */
  perThread: number;
}

/**
 * Time per increment per thread for an all-writer machine. A transfer costs
 * the measured handoff between the two vCPUs; any other counted increment
 * costs `local`, the padded measurement. The writers that share a line take
 * turns on it, so with equal shares each thread's time per increment is the
 * line's mean cost times the number of writers on it. Null when nothing is
 * counted or a core only reads.
 */
export function estimate(m: Machine, local: number): Estimate | null {
  if (m.roles.some((r) => r !== "write")) return null;
  const cost = Array(m.lines).fill(0);
  const count = Array(m.lines).fill(0);
  for (const e of m.trace) {
    if (e.source === "memory") continue;
    cost[e.line] += e.source === "core" ? handoff(e.from, e.core) : local;
    count[e.line] += 1;
  }
  const writers = Array(m.lines).fill(0);
  m.roles.forEach((_, c) => (writers[lineOf(m.stride, c)] += 1));
  let perThread = -1;
  let counted = 0;
  for (let l = 0; l < m.lines; l++) {
    counted += count[l];
    if (count[l]) perThread = Math.max(perThread, (cost[l] / count[l]) * writers[l]);
  }
  return counted ? { counted, perThread } : null;
}

/** The access order the figure opens on: strict alternation, then runs of four. */
export const START = [0, 1, 2, 3, 0, 1, 2, 3, 0, 0, 0, 0, 1, 1, 1, 1];
export const MAX_ACCESSES = 48;

export function parseConfig(threads: unknown, readers: unknown): Config {
  return { threads: Number(threads) === 2 ? 2 : 4, readers: readers === true || readers === "true" || readers === "read" };
}
