// Three branch predictors simulated on the benchmark loop
//
//   for (i = 0; i < n; i++) { if (array[i] < threshold) sum += array[i]; }
//
// which has two conditional branches per element: the `if` (its outcomes are
// the reader's pattern) and the loop's back edge (always taken). Each
// predictor sees both, in program order, and predicts each from its own state:
//
// - two-bit: one saturating counter per branch (Smith 1981).
// - gshare: a global history register of the last h outcomes of all branches,
//   XORed with the branch address to index one table of 2^h counters
//   (McFarling 1993). The loop branch's outcomes take half the history.
// - local: each branch's own last h outcomes index that branch's own table of
//   2^h counters (a per-address two-level predictor, Yeh and Patt 1992).
//
// Counters start at 2 (weakly taken) and histories at 0. No DOM access.

import { mulberry32 } from "../../shared/random";

export const IF_PC = 0x40;
export const LOOP_PC = 0x4c;
export const MAX_H = 8;
export const SHOW = 32;

/** Recorded per-element times from the note's results table, in ns. */
export const MEASURED = { sorted: 0.85, branchless: 1.41, random: 2.75 };
/** (2.75 - 0.85) / 0.5: the note's per-misprediction cost. */
export const NS_PER_MISS = (MEASURED.random - MEASURED.sorted) / 0.5;
export const nsPerElement = (missesPerElement: number): number => MEASURED.sorted + NS_PER_MISS * missesPerElement;

export type Spec = { kind: "periodic"; cells: boolean[] } | { kind: "random" } | { kind: "sorted" };

/** Reads the reader's pattern: T and N letters, "r" for random, or "sorted". Null if unreadable. */
export function parse(text: string): Spec | null {
  const t = text.trim().toLowerCase().replace(/[\s,]/g, "");
  if (t === "r" || t === "random") return { kind: "random" };
  if (t === "sorted") return { kind: "sorted" };
  if (!t.length || t.length > 24 || !/^[tn]+$/.test(t)) return null;
  return { kind: "periodic", cells: [...t].map((c) => c === "t") };
}

export const specText = (s: Spec): string =>
  s.kind === "periodic" ? s.cells.map((c) => (c ? "T" : "N")).join("") : s.kind === "random" ? "r" : "sorted";

export const WARMUP = 4096;

/** The `if` outcomes to simulate (1 = taken), and the index from which steady state is measured. */
export function outcomes(spec: Spec, p = 0.5, seed = 1): { outs: Uint8Array; from: number } {
  if (spec.kind === "sorted") {
    // The benchmark's sorted array: the first half below the threshold. Counted over the whole run.
    const n = 1 << 20;
    const outs = new Uint8Array(n);
    outs.fill(1, 0, n / 2);
    return { outs, from: 0 };
  }
  if (spec.kind === "random") {
    const n = WARMUP + 100_000;
    const rand = mulberry32(seed);
    const outs = new Uint8Array(n);
    for (let i = 0; i < n; i++) outs[i] = rand() < p ? 1 : 0;
    return { outs, from: WARMUP };
  }
  const L = spec.cells.length;
  const measure = Math.ceil(4096 / L) * L;
  const n = WARMUP + measure;
  const outs = new Uint8Array(n);
  for (let i = 0; i < n; i++) outs[i] = spec.cells[i % L] ? 1 : 0;
  return { outs, from: n - measure };
}

export type Name = "twoBit" | "gshare" | "local";

export interface Result {
  name: Name;
  /** Mispredictions of the `if` and of the loop branch in the measured part. */
  ifMisses: number;
  loopMisses: number;
  measured: number;
  /** Mispredictions per element, both branches. */
  rate: number;
  /** The first SHOW predictions for the `if` (1 = taken). */
  first: number[];
  /** Counter values at the end of the run. */
  table: number[];
  /** Table entries the `if` used during the measured part. */
  used: number[];
  /** Entries only the loop branch used during the measured part. */
  loopUsed: number[];
  /** The `if`'s history register at the end (local), or the global one (gshare); low bit is the newest outcome. */
  history: number;
}

const bump = (c: number, taken: number) => (taken ? Math.min(3, c + 1) : Math.max(0, c - 1));

interface Core {
  predictIf(): [number, number];
  predictLoop(): [number, number];
  update(entry: number, taken: number, isIf: boolean): void;
  table(): number[];
  history(): number;
}

function twoBit(): Core {
  const t = [2, 2];
  return {
    predictIf: () => [t[0] >= 2 ? 1 : 0, 0],
    predictLoop: () => [t[1] >= 2 ? 1 : 0, 1],
    update: (e, x) => (t[e] = bump(t[e], x)),
    table: () => [t[0]],
    history: () => 0,
  };
}

function gshare(h: number): Core {
  const mask = (1 << h) - 1;
  const t = new Array(1 << h).fill(2);
  let g = 0;
  const index = (pc: number) => ((pc >> 2) ^ g) & mask;
  return {
    predictIf: () => {
      const e = index(IF_PC);
      return [t[e] >= 2 ? 1 : 0, e];
    },
    predictLoop: () => {
      const e = index(LOOP_PC);
      return [t[e] >= 2 ? 1 : 0, e];
    },
    update: (e, x) => {
      t[e] = bump(t[e], x);
      g = ((g << 1) | x) & mask;
    },
    table: () => [...t],
    history: () => g,
  };
}

function local(h: number): Core {
  const mask = (1 << h) - 1;
  const tables = [new Array(1 << h).fill(2), new Array(1 << h).fill(2)];
  const hist = [0, 0];
  return {
    predictIf: () => [tables[0][hist[0]] >= 2 ? 1 : 0, hist[0]],
    predictLoop: () => [tables[1][hist[1]] >= 2 ? 1 : 0, hist[1]],
    update: (e, x, isIf) => {
      const b = isIf ? 0 : 1;
      tables[b][e] = bump(tables[b][e], x);
      hist[b] = ((hist[b] << 1) | x) & mask;
    },
    table: () => [...tables[0]],
    history: () => hist[0],
  };
}

export function simulate(name: Name, outs: Uint8Array, from: number, h: number): Result {
  const core = name === "twoBit" ? twoBit() : name === "gshare" ? gshare(h) : local(h);
  let ifMisses = 0;
  let loopMisses = 0;
  const first: number[] = [];
  const used = new Set<number>();
  const loopUsed = new Set<number>();
  for (let i = 0; i < outs.length; i++) {
    const x = outs[i];
    const [p, e] = core.predictIf();
    if (i < SHOW) first.push(p);
    if (i >= from) {
      if (p !== x) ifMisses++;
      used.add(e);
    }
    core.update(e, x, true);
    const [q, f] = core.predictLoop();
    if (i >= from) {
      if (q !== 1) loopMisses++;
      loopUsed.add(f);
    }
    core.update(f, 1, false);
  }
  const measured = outs.length - from;
  const tableUsedByIf = name === "twoBit" ? [0] : [...used].sort((a, b) => a - b);
  return {
    name,
    ifMisses,
    loopMisses,
    measured,
    rate: (ifMisses + loopMisses) / measured,
    first,
    table: core.table(),
    used: tableUsedByIf,
    loopUsed: name === "gshare" ? [...loopUsed].filter((e) => !used.has(e)).sort((a, b) => a - b) : [],
    history: core.history(),
  };
}

export const NAMES: Name[] = ["twoBit", "gshare", "local"];

export function simulateAll(spec: Spec, h: number, p = 0.5): { outs: Uint8Array; results: Result[] } {
  const { outs, from } = outcomes(spec, p);
  return { outs, results: NAMES.map((n) => simulate(n, outs, from, h)) };
}
