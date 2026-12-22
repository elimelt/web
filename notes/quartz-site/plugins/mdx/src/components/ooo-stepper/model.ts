// A cycle-level model of a small out-of-order core: register renaming with a
// map table and free list, a reorder buffer (ROB), oldest-first issue, and
// in-order commit with precise traps. It runs the instructions for real:
// every result is computed from physical registers, so the tests can check
// that the committed architectural state equals sequential execution.
//
// Each cycle runs, in this order:
//   1. commit: up to `width` complete instructions leave the ROB head, in
//      program order, freeing the physical register their destination used
//      to map to. A complete instruction at the head that faults instead
//      squashes itself and everything younger and restores the map table.
//   2. issue: up to `width` waiting instructions whose source registers are
//      ready start executing, oldest first. With inOrder set, issue stops at
//      the first waiting instruction that is not ready.
//   3. dispatch: up to `width` new instructions are renamed and enter the
//      ROB, if the ROB has a free entry and the free list a register.
// An instruction issued at cycle i with latency L has its result ready at
// cycle i + L: a dependent can issue then, and it can commit then.

export type Op = "ld" | "add" | "sub" | "addi" | "mul";

export interface Instr {
  op: Op;
  rd: number;
  rs1: number;
  rs2?: number;
  imm?: number;
  /** A load that misses the cache. */
  miss?: boolean;
  /** Raises an exception when it executes (a page fault, say). */
  fault?: boolean;
}

export interface Config {
  width: number;
  robSize: number;
  physRegs: number;
  inOrder: boolean;
  missLatency: number;
}

export const ARCH_REGS = 8; // x0..x7; x0 reads as 0 and is never written
export const LATENCY: Record<Op, number> = { ld: 2, add: 1, sub: 1, addi: 1, mul: 3 };

export const latencyOf = (ins: Instr, cfg: Config) => (ins.op === "ld" && ins.miss ? cfg.missLatency : LATENCY[ins.op]);

export interface Timing {
  dispatch: number; // -1 if never dispatched
  issue: number; // -1 if never issued
  ready: number; // issue + latency, or -1
  commit: number; // -1 if never committed
  squashed: number; // cycle it was squashed by a trap, or -1
  pdst: number; // physical destination, or -1
  psrc: number[];
  oldPdst: number; // the mapping pdst replaced, freed when this commits
}

export interface Run {
  timing: Timing[];
  cycles: number; // cycles until the last commit (or the trap), counting cycle 0
  trap: { index: number; cycle: number } | null;
  /** Architectural register values after the run (committed state). */
  arch: number[];
  /** ROB occupancy at the end of each cycle. */
  robUse: number[];
}

export const initialArch = (): number[] => Array.from({ length: ARCH_REGS }, (_, i) => (i === 0 ? 0 : 10 * i + 1));
export const memory = (addr: number) => (addr * 7 + 3) % 1009;

export function evaluate(ins: Instr, a: number, b: number): number {
  switch (ins.op) {
    case "ld":
      return memory(a + (ins.imm ?? 0));
    case "add":
      return (a + b) % 100003;
    case "sub":
      return (((a - b) % 100003) + 100003) % 100003;
    case "addi":
      return (a + (ins.imm ?? 0)) % 100003;
    case "mul":
      return (a * b) % 100003;
  }
}

export const sources = (ins: Instr): number[] => (ins.op === "add" || ins.op === "sub" || ins.op === "mul" ? [ins.rs1, ins.rs2 ?? 0] : [ins.rs1]);
export const writes = (ins: Instr) => ins.rd !== 0;

/** Sequential execution: the architectural state the program defines. */
export function sequential(prog: Instr[]): { arch: number[]; trapAt: number | null } {
  const x = initialArch();
  for (let i = 0; i < prog.length; i++) {
    const ins = prog[i];
    if (ins.fault) return { arch: x, trapAt: i };
    const [a, b = 0] = sources(ins).map((r) => x[r]);
    if (writes(ins)) x[ins.rd] = evaluate(ins, a, b);
  }
  return { arch: x, trapAt: null };
}

export function simulate(prog: Instr[], cfg: Config, maxCycles = 400): Run {
  const n = prog.length;
  const timing: Timing[] = prog.map(() => ({ dispatch: -1, issue: -1, ready: -1, commit: -1, squashed: -1, pdst: -1, psrc: [], oldPdst: -1 }));
  // Physical registers: p0..p7 hold the initial architectural values.
  const value: number[] = new Array(cfg.physRegs).fill(0);
  const readyAt: number[] = new Array(cfg.physRegs).fill(Infinity);
  const init = initialArch();
  for (let r = 0; r < ARCH_REGS; r++) {
    value[r] = init[r];
    readyAt[r] = 0;
  }
  const rat = Array.from({ length: ARCH_REGS }, (_, r) => r);
  const committedRat = rat.slice();
  const free: number[] = [];
  for (let p = ARCH_REGS; p < cfg.physRegs; p++) free.push(p);

  const rob: number[] = []; // instruction indices, oldest first
  let next = 0; // next instruction to dispatch
  let trap: Run["trap"] = null;
  const robUse: number[] = [];
  let cycle = 0;

  for (; cycle < maxCycles; cycle++) {
    // 1. Commit.
    for (let w = 0; w < cfg.width && rob.length; w++) {
      const i = rob[0];
      const t = timing[i];
      if (t.issue < 0 || t.ready > cycle) break;
      if (prog[i].fault) {
        trap = { index: i, cycle };
        for (const j of rob) {
          timing[j].squashed = cycle;
          if (timing[j].pdst >= 0) free.push(timing[j].pdst);
        }
        rob.length = 0;
        for (let r = 0; r < ARCH_REGS; r++) rat[r] = committedRat[r];
        break;
      }
      rob.shift();
      t.commit = cycle;
      if (writes(prog[i])) {
        committedRat[prog[i].rd] = t.pdst;
        free.push(t.oldPdst);
      }
    }
    if (trap) {
      robUse.push(0);
      cycle++;
      break;
    }

    // 2. Issue, oldest first.
    let issued = 0;
    for (const i of rob) {
      if (issued >= cfg.width) break;
      const t = timing[i];
      if (t.issue >= 0) continue;
      const ok = t.dispatch < cycle && t.psrc.every((p) => readyAt[p] <= cycle);
      if (!ok) {
        if (cfg.inOrder) break;
        continue;
      }
      t.issue = cycle;
      t.ready = cycle + latencyOf(prog[i], cfg);
      const [a, b = 0] = t.psrc.map((p) => value[p]);
      if (t.pdst >= 0) {
        value[t.pdst] = evaluate(prog[i], a, b);
        readyAt[t.pdst] = t.ready;
      }
      issued++;
    }

    // 3. Dispatch (rename).
    for (let w = 0; w < cfg.width && next < n; w++) {
      const ins = prog[next];
      if (rob.length >= cfg.robSize) break;
      if (writes(ins) && free.length === 0) break;
      const t = timing[next];
      t.dispatch = cycle;
      t.psrc = sources(ins).map((r) => rat[r]);
      if (writes(ins)) {
        t.oldPdst = rat[ins.rd];
        t.pdst = free.shift() as number;
        readyAt[t.pdst] = Infinity;
        rat[ins.rd] = t.pdst;
      }
      rob.push(next);
      next++;
    }

    robUse.push(rob.length);
    if (next >= n && rob.length === 0) {
      cycle++;
      break;
    }
  }

  const arch = committedRat.map((p) => value[p]);
  return { timing, cycles: cycle, trap, arch, robUse };
}

// ---------------------------------------------------------------- text

const R = (r: number) => `x${r}`;
const P = (p: number) => `p${p}`;

/** The instruction in assembly syntax, with architectural or physical names. */
export function asm(ins: Instr, t?: Timing): string {
  const d = t ? (t.pdst >= 0 ? P(t.pdst) : R(0)) : R(ins.rd);
  const s = t ? t.psrc.map(P) : sources(ins).map(R);
  switch (ins.op) {
    case "ld":
      return `ld ${d}, ${ins.imm ?? 0}(${s[0]})`;
    case "addi":
      return `addi ${d}, ${s[0]}, ${ins.imm ?? 0}`;
    default:
      return `${ins.op} ${d}, ${s[0]}, ${s[1]}`;
  }
}

/** Parses "ld x1, 0(x2)", "add x3, x1, x4", "addi x5, x4, 1", with optional " !miss" or " !fault". */
export function parse(line: string): Instr {
  const miss = /!miss/.test(line);
  const fault = /!fault/.test(line);
  const body = line.replace(/!\w+/g, "").trim();
  const [op, rest] = [body.slice(0, body.indexOf(" ")), body.slice(body.indexOf(" ") + 1)];
  const reg = (s: string) => {
    const m = /^x([0-7])$/.exec(s.trim());
    if (!m) throw new Error(`bad register ${s} in ${line}`);
    return Number(m[1]);
  };
  const parts = rest.split(",").map((s) => s.trim());
  if (op === "ld") {
    const m = /^(-?\d+)\((x[0-7])\)$/.exec(parts[1]);
    if (!m) throw new Error(`bad address in ${line}`);
    return { op, rd: reg(parts[0]), rs1: reg(m[2]), imm: Number(m[1]), miss, fault };
  }
  if (op === "addi") return { op, rd: reg(parts[0]), rs1: reg(parts[1]), imm: Number(parts[2]), fault };
  if (op === "add" || op === "sub" || op === "mul") return { op, rd: reg(parts[0]), rs1: reg(parts[1]), rs2: reg(parts[2]), fault };
  throw new Error(`unknown op in ${line}`);
}

// ---------------------------------------------------------------- presets

export interface Variant {
  label: string;
  over: Partial<Config>;
}

export interface Preset {
  title: string;
  lines: string[];
  config: Config;
  /**
   * Runs drawn one above the other on a shared cycle axis. A preset with one
   * run that traps also shows the rename map and the ROB in the cycle before
   * the trap and in the trap cycle.
   */
  variants: Variant[];
}

const base: Config = { width: 2, robSize: 8, physRegs: 24, inOrder: false, missLatency: 10 };

export const presets: Record<string, Preset> = {
  miss: {
    title: "A cache miss with independent work behind it",
    lines: [
      "ld x1, 0(x2) !miss",
      "add x3, x1, x1",
      "mul x4, x5, x5",
      "addi x5, x4, 1",
      "add x6, x5, x4",
      "addi x4, x6, 2",
      "mul x7, x6, x4",
      "addi x2, x2, 8",
      "sub x7, x3, x7",
    ],
    config: { ...base },
    variants: [
      { label: "Out-of-order issue", over: { inOrder: false } },
      { label: "In-order issue", over: { inOrder: true } },
    ],
  },
  window: {
    title: "Two misses separated by six independent instructions",
    lines: [
      "ld x1, 0(x2) !miss",
      "addi x3, x0, 1",
      "addi x4, x0, 2",
      "addi x7, x0, 3",
      "addi x3, x0, 4",
      "addi x4, x0, 5",
      "addi x7, x0, 6",
      "ld x5, 0(x6) !miss",
    ],
    config: { ...base, robSize: 6 },
    variants: [
      { label: "8 ROB entries", over: { robSize: 8 } },
      { label: "7 ROB entries", over: { robSize: 7 } },
    ],
  },
  fault: {
    title: "A load that faults after younger instructions finished",
    lines: ["mul x3, x4, x4", "ld x1, 8(x2) !miss !fault", "addi x5, x0, 7", "add x6, x5, x5", "addi x3, x3, 1", "add x7, x1, x6"],
    config: { ...base, missLatency: 6 },
    variants: [{ label: "Out-of-order issue", over: {} }],
  },
};

export const presetKey = (k: unknown): string => (typeof k === "string" && k in presets ? k : "miss");
export const programOf = (p: Preset): Instr[] => p.lines.map(parse);

/** State at the end of cycle c, derived from a run, for the panels under the grid. */
export function stateAt(prog: Instr[], run: Run, c: number) {
  const rat = Array.from({ length: ARCH_REGS }, (_, r) => r);
  const trapped = run.trap && run.trap.cycle <= c;
  for (let i = 0; i < prog.length; i++) {
    const t = run.timing[i];
    if (!writes(prog[i])) continue;
    const counts = trapped ? t.commit >= 0 && t.commit <= c : t.dispatch >= 0 && t.dispatch <= c;
    if (counts) rat[prog[i].rd] = t.pdst;
  }
  const rob: { index: number; status: "wait" | "exec" | "done" }[] = [];
  for (let i = 0; i < prog.length; i++) {
    const t = run.timing[i];
    if (t.dispatch < 0 || t.dispatch > c) continue;
    if (t.commit >= 0 && t.commit <= c) continue;
    if (t.squashed >= 0 && t.squashed <= c) continue;
    const status = t.issue < 0 || t.issue > c ? "wait" : t.ready > c ? "exec" : "done";
    rob.push({ index: i, status });
  }
  return { rat, rob };
}

/** What one cell of the timeline grid shows: instruction i at cycle c. */
export type Cell = "" | "D" | "wait" | "E" | "done" | "C" | "X";
export function cell(t: Timing, c: number): Cell {
  if (t.dispatch < 0 || c < t.dispatch) return "";
  if (t.squashed >= 0 && c >= t.squashed) return c === t.squashed ? "X" : "";
  if (t.commit >= 0 && c > t.commit) return "";
  if (c === t.commit) return "C";
  if (c === t.dispatch) return "D";
  if (t.issue < 0 || c < t.issue) return "wait";
  if (c < t.ready) return "E";
  return "done";
}
