// Operational memory models for small litmus tests, free of the DOM.
//
// SC: every instruction acts on the one shared memory, in some interleaving
// of the threads (Lamport 1979).
// TSO: the x86-TSO abstract machine of Owens, Sarkar and Sewell (TPHOLs 2009;
// Sewell et al., CACM 2010). Each thread has a FIFO store buffer. A store
// enters its thread's buffer; a load returns the newest buffered store to the
// same location, or else memory; the oldest buffered store may drain to
// memory at any time; mfence waits until its thread's buffer is empty.
// PSO: SPARC partial store order, the same machine except that any buffered
// store may drain as long as no older store to the same location is ahead of
// it, so stores to different locations can reach memory out of order.
//
// enumerate() explores every reachable state with memoization and returns
// each final outcome together with one action sequence that reaches it.

export type ModelId = "sc" | "tso" | "pso";
export const MODELS: { id: ModelId; label: string }[] = [
  { id: "sc", label: "SC" },
  { id: "tso", label: "x86-TSO" },
  { id: "pso", label: "PSO" },
];

export type Instr =
  | { k: "W"; loc: string; val: number }
  | { k: "R"; loc: string; reg: string }
  | { k: "F" };

/** What an outcome records: a register's final value, or a location's final value in memory. */
export type Observable = { reg: string } | { loc: string };

export interface Test {
  id: string;
  label: string;
  threads: Instr[][];
  observe: Observable[];
  /** The outcome SC forbids and the note discusses. */
  relaxed: string;
  /** One sentence on what the test shows. */
  blurb: string;
}

const W = (loc: string, val: number): Instr => ({ k: "W", loc, val });
const R = (reg: string, loc: string): Instr => ({ k: "R", loc, reg });
const F: Instr = { k: "F" };

export const TESTS: Test[] = [
  {
    id: "sb",
    label: "SB",
    threads: [[W("x", 1), R("r0", "y")], [W("y", 1), R("r1", "x")]],
    observe: [{ reg: "r0" }, { reg: "r1" }],
    relaxed: "r0=0 r1=0",
    blurb: "Store buffering: each thread stores, then loads the other location.",
  },
  {
    id: "sb-mfence",
    label: "SB+mfence",
    threads: [[W("x", 1), F, R("r0", "y")], [W("y", 1), F, R("r1", "x")]],
    observe: [{ reg: "r0" }, { reg: "r1" }],
    relaxed: "r0=0 r1=0",
    blurb: "SB with an mfence between each store and load.",
  },
  {
    id: "mp",
    label: "MP",
    threads: [[W("x", 1), W("y", 1)], [R("r0", "y"), R("r1", "x")]],
    observe: [{ reg: "r0" }, { reg: "r1" }],
    relaxed: "r0=1 r1=0",
    blurb: "Message passing: data x, then flag y; the reader loads the flag, then the data.",
  },
  {
    id: "lb",
    label: "LB",
    threads: [[R("r0", "x"), W("y", 1)], [R("r1", "y"), W("x", 1)]],
    observe: [{ reg: "r0" }, { reg: "r1" }],
    relaxed: "r0=1 r1=1",
    blurb: "Load buffering: each thread loads, then stores the location the other loads.",
  },
  {
    id: "iriw",
    label: "IRIW",
    threads: [[W("x", 1)], [W("y", 1)], [R("r0", "x"), R("r1", "y")], [R("r2", "y"), R("r3", "x")]],
    observe: [{ reg: "r0" }, { reg: "r1" }, { reg: "r2" }, { reg: "r3" }],
    relaxed: "r0=1 r1=0 r2=1 r3=0",
    blurb: "Independent reads of independent writes: do two readers agree on the order of two writes?",
  },
  {
    id: "2+2w",
    label: "2+2W",
    threads: [[W("x", 1), W("y", 2)], [W("y", 1), W("x", 2)]],
    observe: [{ loc: "x" }, { loc: "y" }],
    relaxed: "x=1 y=1",
    blurb: "Two writes per thread; the outcome is the final memory.",
  },
];

export const DEFAULT_TEST = "sb";

export function testById(id: unknown): Test {
  return TESTS.find((t) => t.id === id) ?? TESTS[0];
}

export function modelKey(v: unknown): ModelId {
  return v === "sc" || v === "pso" ? v : "tso";
}

export function locations(test: Test): string[] {
  const s = new Set<string>();
  for (const th of test.threads) for (const i of th) if (i.k !== "F") s.add(i.loc);
  for (const o of test.observe) if ("loc" in o) s.add(o.loc);
  return [...s].sort();
}

export interface Store {
  loc: string;
  val: number;
}

export interface State {
  pc: number[];
  buf: Store[][];
  mem: Record<string, number>;
  regs: Record<string, number>;
}

export type Action = { k: "exec"; t: number } | { k: "drain"; t: number; i: number };

export function initial(test: Test): State {
  const mem: Record<string, number> = {};
  for (const l of locations(test)) mem[l] = 0;
  const regs: Record<string, number> = {};
  for (const th of test.threads) for (const i of th) if (i.k === "R") regs[i.reg] = 0;
  return { pc: test.threads.map(() => 0), buf: test.threads.map(() => []), mem, regs };
}

const clone = (s: State): State => ({
  pc: [...s.pc],
  buf: s.buf.map((b) => b.map((e) => ({ ...e }))),
  mem: { ...s.mem },
  regs: { ...s.regs },
});

export function nextInstr(test: Test, s: State, t: number): Instr | null {
  return s.pc[t] < test.threads[t].length ? test.threads[t][s.pc[t]] : null;
}

/** Can thread t execute its next instruction now? */
export function canExec(test: Test, model: ModelId, s: State, t: number): boolean {
  const ins = nextInstr(test, s, t);
  if (!ins) return false;
  if (ins.k === "F" && model !== "sc") return s.buf[t].length === 0;
  return true;
}

/** Can buffered store i of thread t drain to memory now? */
export function canDrain(model: ModelId, s: State, t: number, i: number): boolean {
  const b = s.buf[t];
  if (model === "sc" || i < 0 || i >= b.length) return false;
  if (model === "tso") return i === 0;
  for (let j = 0; j < i; j++) if (b[j].loc === b[i].loc) return false;
  return true;
}

export function actions(test: Test, model: ModelId, s: State): Action[] {
  const out: Action[] = [];
  for (let t = 0; t < test.threads.length; t++) {
    if (canExec(test, model, s, t)) out.push({ k: "exec", t });
    for (let i = 0; i < s.buf[t].length; i++) if (canDrain(model, s, t, i)) out.push({ k: "drain", t, i });
  }
  return out;
}

/** The value a load of loc by thread t returns now. */
export function readValue(s: State, t: number, loc: string): number {
  const b = s.buf[t];
  for (let j = b.length - 1; j >= 0; j--) if (b[j].loc === loc) return b[j].val;
  return s.mem[loc];
}

/** Applies an action, returning a new state. Throws if the action is not enabled. */
export function apply(test: Test, model: ModelId, s: State, a: Action): State {
  const n = clone(s);
  if (a.k === "drain") {
    if (!canDrain(model, s, a.t, a.i)) throw new Error("drain not enabled");
    const [st] = n.buf[a.t].splice(a.i, 1);
    n.mem[st.loc] = st.val;
    return n;
  }
  if (!canExec(test, model, s, a.t)) throw new Error("exec not enabled");
  const ins = test.threads[a.t][s.pc[a.t]];
  if (ins.k === "W") {
    if (model === "sc") n.mem[ins.loc] = ins.val;
    else n.buf[a.t].push({ loc: ins.loc, val: ins.val });
  } else if (ins.k === "R") {
    n.regs[ins.reg] = readValue(s, a.t, ins.loc);
  }
  n.pc[a.t]++;
  return n;
}

export function isFinal(test: Test, s: State): boolean {
  return s.pc.every((p, t) => p >= test.threads[t].length) && s.buf.every((b) => b.length === 0);
}

export function observableName(o: Observable): string {
  return "reg" in o ? o.reg : o.loc;
}

export function outcomeOf(test: Test, s: State): string {
  return test.observe.map((o) => `${observableName(o)}=${"reg" in o ? s.regs[o.reg] : s.mem[o.loc]}`).join(" ");
}

const keyOf = (s: State): string => JSON.stringify([s.pc, s.buf, s.mem, s.regs]);

export interface Enumeration {
  /** Every final outcome, in a stable order, with one action sequence that reaches it. */
  outcomes: Map<string, Action[]>;
  /** Number of distinct states visited. */
  states: number;
}

export function enumerate(test: Test, model: ModelId): Enumeration {
  // For each state, the set of outcomes reachable from it, plus a witness
  // suffix for each. Memoized by state, so shared sub-trees are explored once.
  const memo = new Map<string, Map<string, Action[]>>();
  const go = (s: State): Map<string, Action[]> => {
    const k = keyOf(s);
    const hit = memo.get(k);
    if (hit) return hit;
    const res = new Map<string, Action[]>();
    if (isFinal(test, s)) res.set(outcomeOf(test, s), []);
    else
      for (const a of actions(test, model, s))
        for (const [o, path] of go(apply(test, model, s, a))) if (!res.has(o)) res.set(o, [a, ...path]);
    memo.set(k, res);
    return res;
  };
  const found = go(initial(test));
  const outcomes = new Map([...found.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return { outcomes, states: memo.size };
}

/** Every combination of the values each observable can take, sorted: the rows of the outcome table. */
export function candidateOutcomes(test: Test): string[] {
  const vals = (o: Observable): number[] => {
    const s = new Set<number>([0]);
    const loc = "reg" in o ? test.threads.flat().find((i) => i.k === "R" && i.reg === o.reg)! : null;
    const l = loc && loc.k === "R" ? loc.loc : (o as { loc: string }).loc;
    for (const i of test.threads.flat()) if (i.k === "W" && i.loc === l) s.add(i.val);
    // A location that every thread writes is never 0 at the end.
    if ("loc" in o && test.threads.flat().some((i) => i.k === "W" && i.loc === l)) s.delete(0);
    return [...s].sort((a, b) => a - b);
  };
  let rows: string[][] = [[]];
  for (const o of test.observe) {
    const next: string[][] = [];
    for (const r of rows) for (const v of vals(o)) next.push([...r, `${observableName(o)}=${v}`]);
    rows = next;
  }
  return rows.map((r) => r.join(" ")).sort();
}

/** Describes an instruction for display. */
export function instrText(i: Instr): string {
  if (i.k === "W") return `${i.loc} = ${i.val}`;
  if (i.k === "R") return `${i.reg} = ${i.loc}`;
  return "mfence";
}

export function actionText(test: Test, s: State, a: Action): string {
  if (a.k === "drain") {
    const st = s.buf[a.t][a.i];
    return `T${a.t} buffer drains ${st.loc} = ${st.val}`;
  }
  const ins = test.threads[a.t][s.pc[a.t]];
  if (ins.k === "R") return `T${a.t} runs ${ins.reg} = ${ins.loc} (reads ${readValue(s, a.t, ins.loc)})`;
  return `T${a.t} runs ${instrText(ins)}`;
}

/** Replays a sequence of actions from the initial state. */
export function replay(test: Test, model: ModelId, path: Action[]): State {
  let s = initial(test);
  for (const a of path) s = apply(test, model, s, a);
  return s;
}
