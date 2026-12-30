// One warp scheduler of an SM, cycle by cycle. Each cycle it issues at most one
// instruction, from one of W warps that all run the same loop. The rules are
// those of gpu-basics-experiments/sim.py, and the tests compare the two:
//
// - An instruction is ready when no register it reads or writes has a pending result.
// - The result of arithmetic is ready ALU cycles after issue.
// - Loads and stores share one memory pipe that moves BETA bytes per cycle, first
//   come, first served. A load is ready at the later of issue + L and the end of its transfer.
// - "turns" takes the first ready warp after the last one that issued. "stay" keeps
//   the last one while it is ready, then takes the lowest-numbered ready warp.

import { PROGRAMS, type Ins } from "./programs.ts";

export type Loop = keyof typeof PROGRAMS;
export type Rule = "stay" | "turns";

/** Cycles until a dependent FP32 or INT32 instruction can issue on GH100 (Jarmusch et al. 2025, Table III). */
export const ALU = 4;
/** One scheduler's share of an H100 SXM's 3.35 TB/s, in bytes per cycle at 1.98 GHz. */
export const BETA = 3.35e12 / (132 * 4 * 1.98e9);
/** Cycles for a load from memory on an H800 PCIe (Luo et al. 2025, Table 3). */
export const LATENCY = 656;
/** 64 warps per SM over 4 schedulers. */
export const SLOTS = 16;
export const WARM = 5000;
export const MEASURE = 10000;

/** What a warp does in one cycle. */
export const WAITS = 0;
export const BUSY = 1;
export const ISSUES = 2;

export interface Run {
  issued: number;
  /** Cycles in which the memory pipe was moving bytes. */
  busy: number;
  /** Cycles without an issue while some warp waited for a load, and the rest of the empty ones. */
  emptyMem: number;
  emptyAlu: number;
  /** W rows of `len` cycles, when a trace was asked for. */
  trace?: Uint8Array;
  /** Start and end of each transfer that touches the trace, relative to its start. */
  transfers?: [number, number][];
}

export interface Options {
  warm?: number;
  measure?: number;
  trace?: { from: number; len: number };
}

export function simulate(loop: Loop, W: number, L: number, rule: Rule, opts: Options = {}): Run {
  const prog: Ins[] = PROGRAMS[loop];
  const warm = opts.warm ?? WARM;
  const end = warm + (opts.measure ?? MEASURE);
  const tr = opts.trace;
  const pc = new Array<number>(W).fill(0);
  const ready = Array.from({ length: W }, () => new Map<string, { at: number; load: boolean }>());
  const run: Run = { issued: 0, busy: 0, emptyMem: 0, emptyAlu: 0 };
  if (tr) Object.assign(run, { trace: new Uint8Array(W * tr.len), transfers: [] });
  let pipe = 0;
  let last = W - 1;

  // The pending result that holds a warp's next instruction back the longest.
  const holdUp = (w: number) => {
    const ins = prog[pc[w]];
    let worst = { at: 0, load: false };
    for (const r of [...ins.src, ...ins.dst]) {
      const p = ready[w].get(r);
      if (p && p.at > worst.at) worst = p;
    }
    return worst;
  };
  const held = Array.from({ length: W }, (_, w) => holdUp(w));

  for (let t = 0; t < end; t++) {
    let pick = -1;
    for (let k = 0; k <= W && pick < 0; k++) {
      const w = rule === "turns" ? (last + 1 + k) % W : k ? k - 1 : last;
      if (held[w].at <= t) pick = w;
    }
    if (tr && t >= tr.from && t < tr.from + tr.len) {
      for (let w = 0; w < W; w++) run.trace![w * tr.len + t - tr.from] = w === pick ? ISSUES : held[w].at > t && held[w].load ? WAITS : BUSY;
    }
    if (pick < 0) {
      if (t >= warm) run[held.some((h) => h.load) ? "emptyMem" : "emptyAlu"]++;
      continue;
    }
    const ins = prog[pc[pick]];
    if (ins.cls === "alu") for (const r of ins.dst) ready[pick].set(r, { at: t + ALU, load: false });
    if (ins.bytes) {
      const start = Math.max(t, pipe);
      pipe = start + ins.bytes / BETA;
      run.busy += Math.max(0, Math.min(pipe, end) - Math.max(start, warm));
      if (tr && pipe > tr.from && start < tr.from + tr.len) run.transfers!.push([start - tr.from, pipe - tr.from]);
      if (ins.cls === "load") for (const r of ins.dst) ready[pick].set(r, { at: Math.max(t + L, Math.ceil(pipe)), load: true });
    }
    if (t >= warm) run.issued++;
    pc[pick] = (pc[pick] + 1) % prog.length;
    held[pick] = holdUp(pick);
    last = pick;
  }
  return run;
}

/** Cycles in which one warp alone issues each instruction of a turn of the loop, and the length of the turn. */
export function turn(loop: Loop, L = LATENCY): { issues: number[]; cycles: number } {
  const n = PROGRAMS[loop].length;
  const len = 6 * (L + 600);
  const { trace } = simulate(loop, 1, L, "stay", { warm: 0, measure: len, trace: { from: 0, len } });
  const at = [...trace!.keys()].filter((t) => trace![t] === ISSUES).slice(3 * n, 4 * n + 1);
  return { issues: at.slice(0, n).map((t) => t - at[0]), cycles: at[n] - at[0] };
}

/** Little's law for the issue slot and for the memory pipe. */
export function warpsNeeded(loop: Loop, L = LATENCY) {
  const prog: Ins[] = PROGRAMS[loop];
  const n = prog.length;
  const bytes = prog.reduce((s, i) => s + (i.bytes ?? 0), 0);
  const { cycles } = turn(loop, L);
  return { n, bytes, cycles, scheduler: cycles / n, memory: (BETA * cycles) / bytes, cap: (n * BETA) / bytes };
}
