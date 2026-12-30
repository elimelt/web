// A litmus test drawn as the circle its strange result needs: each operation
// has to come before the next, either because it does so in its thread (a pair
// the machine may or may not keep) or because of what was read or left behind.

export type Pair = "WW" | "WR" | "RR" | "RW";
export const PAIRS: Pair[] = ["WR", "WW", "RR", "RW"];

export interface Op {
  thread: number;
  kind: "W" | "R";
  place: "x" | "y";
  /** What a store writes, or what a load found in the strange result. */
  value: number;
  /** The register a load fills. */
  reg?: string;
}

export interface Link {
  from: number;
  to: number;
  /** Set when both ends are in one thread: the promise this step rests on. */
  pair?: Pair;
  /** Otherwise what we know from the result, and what follows from it. */
  seen?: string;
  so?: string;
}

export interface Test {
  id: string;
  title: string;
  /** What the letters stand for. */
  name?: string;
  /** Operations in the order of the circle. */
  ring: Op[];
  /** Final values that are part of the strange result. */
  end?: Partial<Record<"x" | "y", number>>;
}

const W = (thread: number, place: "x" | "y", value: number): Op => ({ thread, kind: "W", place, value });
const R = (thread: number, reg: string, place: "x" | "y", value: number): Op => ({ thread, kind: "R", place, value, reg });

export const TESTS: Test[] = [
  { id: "SB", name: "Store buffering", title: "Each thread stores, then loads what the other stores", ring: [W(0, "x", 1), R(0, "a", "y", 0), W(1, "y", 1), R(1, "b", "x", 0)] },
  { id: "MP", name: "Message passing", title: "Write data, then set a flag", ring: [W(0, "x", 1), W(0, "y", 1), R(1, "a", "y", 1), R(1, "b", "x", 0)] },
  { id: "LB", name: "Load buffering", title: "Each thread loads, then stores what the other loads", ring: [R(0, "a", "x", 1), W(0, "y", 1), R(1, "b", "y", 1), W(1, "x", 1)] },
  { id: "S", title: "Overwrite the data after reading the flag", ring: [W(0, "x", 2), W(0, "y", 1), R(1, "a", "y", 1), W(1, "x", 1)], end: { x: 2 } },
  { id: "R", title: "Both threads write y, and one then reads x", ring: [W(0, "x", 1), W(0, "y", 1), W(1, "y", 2), R(1, "a", "x", 0)], end: { y: 2 } },
  { id: "2+2W", title: "Two locations, written in opposite orders", ring: [W(0, "x", 1), W(0, "y", 2), W(1, "y", 1), W(1, "x", 2)], end: { x: 1, y: 1 } },
  { id: "WRC", name: "Write-to-read causality", title: "Data and flag written by different threads", ring: [W(0, "x", 1), R(1, "a", "x", 1), W(1, "y", 1), R(2, "b", "y", 1), R(2, "c", "x", 0)] },
  { id: "IRIW", name: "Independent reads of independent writes", title: "Two writers, and two readers in opposite orders", ring: [W(0, "x", 1), R(2, "a", "x", 1), R(2, "b", "y", 0), W(1, "y", 1), R(3, "c", "y", 1), R(3, "d", "x", 0)] },
];

export const test = (id: string): Test => TESTS.find((t) => t.id === id) ?? TESTS[0];

export const opText = (op: Op): string => (op.kind === "W" ? `${op.place} = ${op.value}` : `${op.reg} = ${op.place}`);

export function links(t: Test): Link[] {
  return t.ring.map((p, i) => {
    const to = (i + 1) % t.ring.length;
    const q = t.ring[to];
    if (p.thread === q.thread) return { from: i, to, pair: `${p.kind}${q.kind}` as Pair };
    if (p.kind === "R") return { from: i, to, seen: `${p.reg} read ${p.value}`, so: "so it ran first" };
    if (q.kind === "R") return { from: i, to, seen: `${q.reg} read ${q.value}`, so: "so the store ran first" };
    return { from: i, to, seen: `${p.place} ended as ${q.value}`, so: `so ${opText(p)} ran first` };
  });
}

/** Threads with a fence between their two operations. */
export type Fences = ReadonlySet<number>;
const NONE: Fences = new Set();

/** What holds a step inside a thread: the machine, a fence, or nothing. */
export function holds(t: Test, l: Link, kept: ReadonlySet<Pair>, fences: Fences = NONE): "kept" | "fenced" | "" {
  return kept.has(l.pair!) ? "kept" : fences.has(t.ring[l.from].thread) ? "fenced" : "";
}

/** An order of the operations that gives the strange result, or null if the circle is closed. */
export function order(t: Test, kept: ReadonlySet<Pair>, fences: Fences = NONE): number[] | null {
  const open = links(t).find((l) => l.pair && !holds(t, l, kept, fences));
  if (!open) return null;
  return t.ring.map((_, i) => (open.to + i) % t.ring.length);
}

/** Runs the operations one at a time on one memory. */
export function run(t: Test, at: number[]): Record<string, number> {
  const end: Record<string, number> = { x: 0, y: 0 };
  for (const i of at) {
    const op = t.ring[i];
    if (op.kind === "W") end[op.place] = op.value;
    else end[op.reg!] = end[op.place];
  }
  return end;
}

/** The strange result: every register, and the final values that matter. */
export function strange(t: Test): Record<string, number> {
  return { ...Object.fromEntries(t.ring.filter((o) => o.reg).map((o) => [o.reg!, o.value])), ...t.end };
}

/** The threads as a reader would write them, in program order. */
export function threads(t: Test): string[][] {
  const out: string[][] = [];
  for (const op of t.ring) (out[op.thread] ??= []).push(opText(op));
  return out;
}

export const MACHINES: { id: string; name: string; kept: Pair[] }[] = [
  { id: "sc", name: "Sequential consistency", kept: ["WR", "WW", "RR", "RW"] },
  { id: "x86", name: "x86", kept: ["WW", "RR", "RW"] },
  { id: "weak", name: "ARM, POWER, RISC-V", kept: [] },
];

export interface State {
  test: string;
  kept: Set<Pair>;
  fences: Fences;
}

/** "SB:x86", "MP:WW+RR", or "R:x86:1" with a fence in thread 1. Pairs left out stay as they were; fences don't. */
export function parse(text: string, now: State): State {
  const [id, keep, fence] = text.split(":");
  const machine = MACHINES.find((m) => m.id === keep);
  const kept = keep === undefined ? now.kept : new Set(machine ? machine.kept : PAIRS.filter((p) => keep.split("+").includes(p)));
  return { test: id || now.test, kept, fences: new Set(fence ? fence.split("+").map(Number) : []) };
}
