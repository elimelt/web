// Cycle-level model of one SM sub-partition: one warp scheduler issuing at
// most one instruction per cycle from W resident warps, each running the same
// loop body (real sm_90 SASS, see programs.ts). The rules match the reference
// implementation in content/ml/gpu-programming/gpu-basics-experiments/sim.py
// step for step, so both produce the same cycle counts:
//
// - An instruction is ready when every register it reads or writes has no
//   pending result (an in-order scoreboard).
// - ALU results are ready ALU_LAT cycles after issue.
// - Loads and stores share one memory pipe that moves BETA bytes per cycle in
//   FIFO order; a load's result is ready at max(issue + L, end of transfer).
// - "lrr" picks the first ready warp after the last issuer; "gto" (greedy then
//   oldest) keeps the last issuer while it is ready, else the lowest-numbered.

import { PROGRAMS, type Ins } from "./programs";

export { PROGRAMS };
export type Kernel = keyof typeof PROGRAMS;
export type Policy = "gto" | "lrr";

/** Dependent-issue latency of FP32 and INT32 ops on GH100 (Jarmusch et al. 2025). */
export const ALU_LAT = 4;
/** H100 SXM: 3.35 TB/s shared by 132 SMs × 4 sub-partitions at 1.98 GHz, in bytes per cycle. */
export const BETA = 3.35e12 / (132 * 4 * 1.98e9);
/** Global-memory latency of an H800 PCIe in cycles (Luo et al. 2025, Table 3). */
export const HOPPER_LATENCY = 656;
/** 64 resident warps per SM over 4 schedulers. */
export const MAX_WARPS = 16;
export const WARM = 5000;
export const MEASURE = 10000;

export const KERNELS: Kernel[] = ["add", "add_v4", "poly"];
export const KERNEL_LABEL: Record<Kernel, string> = { add: "add", add_v4: "add, float4", poly: "128 FMAs" };

/** Per-warp state in one cycle, for the timeline. */
export const enum S {
  Idle = 0, // not resident
  IssueAlu = 1,
  IssueMem = 2,
  Ready = 3, // ready, another warp issued
  WaitLoad = 4,
  WaitAlu = 5,
}

interface Compiled {
  n: number;
  cls: Uint8Array; // 0 alu, 1 load, 2 store, 3 branch
  bytes: Float64Array;
  regs: Int32Array[]; // registers read or written: src then dst
  dst: Int32Array[];
  nregs: number;
}

const CLS = { alu: 0, load: 1, store: 2, branch: 3 } as const;
const cache = new Map<Ins[], Compiled>();

function compile(prog: Ins[]): Compiled {
  const hit = cache.get(prog);
  if (hit) return hit;
  const ids = new Map<string, number>();
  const id = (r: string) => {
    if (!ids.has(r)) ids.set(r, ids.size);
    return ids.get(r)!;
  };
  const c: Compiled = {
    n: prog.length,
    cls: Uint8Array.from(prog.map((i) => CLS[i.cls])),
    bytes: Float64Array.from(prog.map((i) => i.bytes ?? 0)),
    regs: prog.map((i) => Int32Array.from([...i.src, ...i.dst].map(id))),
    dst: prog.map((i) => Int32Array.from(i.dst.map(id))),
    nregs: 0,
  };
  c.nregs = ids.size;
  cache.set(prog, c);
  return c;
}

export interface Run {
  issued: number; // instructions issued in the measured window
  busy: number; // cycles of the window in which the memory pipe was transferring
  emptyMem: number; // cycles with no ready warp, some warp waiting on a load
  emptyAlu: number; // cycles with no ready warp, all waiting on ALU results
  trace?: Uint8Array; // W × traceLen states, row-major, when asked for
}

export interface RunOptions {
  warm?: number;
  measure?: number;
  latency?: () => number; // per-load latency, overriding L
  trace?: { from: number; len: number };
}

export function simulate(kernel: Kernel | Ins[], W: number, L: number, policy: Policy, opts: RunOptions = {}): Run {
  const p = compile(typeof kernel === "string" ? PROGRAMS[kernel] : kernel);
  const warm = opts.warm ?? WARM;
  const end = warm + (opts.measure ?? MEASURE);
  const R = p.nregs;
  const ready = new Float64Array(W * R); // cycle a register's pending result is ready
  const fromLoad = new Uint8Array(W * R); // 1 if that result comes from a load
  const pc = new Int32Array(W);
  const tr = opts.trace;
  const trace = tr ? new Uint8Array(W * tr.len) : undefined;
  let pipe = 0;
  let last = W - 1;
  let issued = 0;
  let busy = 0;
  let emptyMem = 0;
  let emptyAlu = 0;

  const isReady = (w: number, t: number) => {
    const regs = p.regs[pc[w]];
    const base = w * R;
    for (let k = 0; k < regs.length; k++) if (ready[base + regs[k]] > t) return false;
    return true;
  };
  // the register with the latest pending result decides what a stalled warp waits on
  const waitsOnLoad = (w: number) => {
    const regs = p.regs[pc[w]];
    const base = w * R;
    let best = -1;
    let load = 0;
    for (let k = 0; k < regs.length; k++) {
      const r = base + regs[k];
      if (ready[r] > best) {
        best = ready[r];
        load = fromLoad[r];
      }
    }
    return load === 1;
  };

  // the cycle at which a stalled warp's next instruction becomes ready
  const blockedUntil = (w: number) => {
    const regs = p.regs[pc[w]];
    const base = w * R;
    let m = 0;
    for (let k = 0; k < regs.length; k++) m = Math.max(m, ready[base + regs[k]]);
    return m;
  };

  for (let t = 0; t < end; t++) {
    let pick = -1;
    if (policy === "lrr") {
      for (let k = 1; k <= W; k++) {
        const w = (last + k) % W;
        if (isReady(w, t)) {
          pick = w;
          break;
        }
      }
    } else if (isReady(last, t)) pick = last;
    else
      for (let w = 0; w < W; w++)
        if (w !== last && isReady(w, t)) {
          pick = w;
          break;
        }

    if (pick < 0) {
      // No warp can issue until the earliest pending result arrives, and nothing
      // changes before then, so the whole gap is classified at once.
      let next = Infinity;
      for (let w = 0; w < W; w++) next = Math.min(next, blockedUntil(w));
      next = Math.min(next, end);
      let mem = false;
      for (let w = 0; w < W && !mem; w++) mem = waitsOnLoad(w);
      const counted = Math.max(0, next - Math.max(t, warm));
      if (mem) emptyMem += counted;
      else emptyAlu += counted;
      if (tr && trace) {
        const a = Math.max(t, tr.from);
        const b = Math.min(next, tr.from + tr.len);
        for (let w = 0; w < W; w++) {
          const st = waitsOnLoad(w) ? S.WaitLoad : S.WaitAlu;
          for (let u = a; u < b; u++) trace[w * tr.len + u - tr.from] = st;
        }
      }
      t = next - 1;
      continue;
    }
    const tIdx = tr && t >= tr.from && t < tr.from + tr.len ? t - tr.from : -1;
    if (tIdx >= 0 && trace) {
      for (let w = 0; w < W; w++) {
        if (w === pick) continue;
        trace[w * tr!.len + tIdx] = isReady(w, t) ? S.Ready : waitsOnLoad(w) ? S.WaitLoad : S.WaitAlu;
      }
    }
    const counting = t >= warm;
    const i = pc[pick];
    const cls = p.cls[i];
    const base = pick * R;
    if (cls === 0) {
      const d = p.dst[i];
      for (let k = 0; k < d.length; k++) {
        ready[base + d[k]] = t + ALU_LAT;
        fromLoad[base + d[k]] = 0;
      }
    } else if (cls === 1 || cls === 2) {
      const start = Math.max(t, pipe);
      pipe = start + p.bytes[i] / BETA;
      busy += Math.max(0, Math.min(pipe, end) - Math.max(start, warm));
      if (cls === 1) {
        const lat = opts.latency ? opts.latency() : L;
        const done = Math.max(t + lat, Math.ceil(pipe));
        const d = p.dst[i];
        for (let k = 0; k < d.length; k++) {
          ready[base + d[k]] = done;
          fromLoad[base + d[k]] = 1;
        }
      }
    }
    if (tIdx >= 0 && trace) trace[pick * tr!.len + tIdx] = cls === 1 || cls === 2 ? S.IssueMem : S.IssueAlu;
    if (counting) issued++;
    pc[pick] = (i + 1) % p.n;
    last = pick;
  }
  return { issued, busy, emptyMem, emptyAlu, trace };
}

/** Cycles between successive iterations of one warp running alone. */
export function period(kernel: Kernel, L: number): number {
  const p = compile(PROGRAMS[kernel]);
  const ready = new Float64Array(p.nregs);
  let pipe = 0;
  let i = 0;
  const starts: number[] = [];
  for (let t = 0; starts.length < 6; t++) {
    const regs = p.regs[i];
    let ok = true;
    for (let k = 0; k < regs.length; k++) if (ready[regs[k]] > t) ok = false;
    if (!ok) continue;
    if (i === 0) starts.push(t);
    const cls = p.cls[i];
    if (cls === 0) for (const r of p.dst[i]) ready[r] = t + ALU_LAT;
    else if (cls === 1 || cls === 2) {
      pipe = Math.max(t, pipe) + p.bytes[i] / BETA;
      if (cls === 1) for (const r of p.dst[i]) ready[r] = Math.max(t + L, Math.ceil(pipe));
    }
    i = (i + 1) % p.n;
  }
  return starts[5] - starts[4];
}

export interface Shape {
  n: number; // instructions per iteration
  loads: number;
  stores: number;
  bytes: number; // bytes a warp moves per iteration
}

export function shape(kernel: Kernel): Shape {
  const prog = PROGRAMS[kernel];
  return {
    n: prog.length,
    loads: prog.filter((i) => i.cls === "load").length,
    stores: prog.filter((i) => i.cls === "store").length,
    bytes: prog.reduce((s, i) => s + (i.bytes ?? 0), 0),
  };
}

export interface Bound {
  T1: number;
  wIssue: number; // T1 / n: warps that keep the issue slot full
  wBw: number; // BETA·T1 / D: warps that keep the memory pipe full
  bwCap: number; // n·BETA / D: issue rate at which the pipe saturates
  at: (W: number) => number; // min(1, W n / T1, n BETA / D)
}

/** Little's law applied to issue slots and to bytes. */
export function bound(kernel: Kernel, L: number): Bound {
  const s = shape(kernel);
  const T1 = period(kernel, L);
  const bwCap = (s.n * BETA) / s.bytes;
  return {
    T1,
    wIssue: T1 / s.n,
    wBw: (BETA * T1) / s.bytes,
    bwCap,
    at: (W) => Math.min(1, (W * s.n) / T1, bwCap),
  };
}

/** Issue utilisation for W = 1..MAX_WARPS. */
export function curve(kernel: Kernel, L: number, policy: Policy): number[] {
  const out: number[] = [];
  for (let W = 1; W <= MAX_WARPS; W++) out.push(simulate(kernel, W, L, policy).issued / MEASURE);
  return out;
}

export interface State {
  kernel: Kernel;
  policy: Policy;
  W: number;
  L: number;
}

export const PRESETS: Record<string, State> = {
  poly: { kernel: "poly", policy: "gto", W: 4, L: HOPPER_LATENCY },
  add: { kernel: "add", policy: "gto", W: 4, L: HOPPER_LATENCY },
  convoy: { kernel: "poly", policy: "lrr", W: 9, L: HOPPER_LATENCY },
};

export const presetKey = (p?: string): string => (p && p in PRESETS ? p : "poly");
