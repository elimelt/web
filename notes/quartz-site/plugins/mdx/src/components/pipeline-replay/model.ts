// Replay of recorded pipeline-parallel training steps, free of the DOM.
//
// timelines.json (written by content/ml/training-systems/distributed/
// pipeline-schedules/analyze.py) holds, for each of eight schedules of
// torch.distributed.pipelining 2.15 run on 4 CPU ranks with m = 8
// microbatches, one recorded step: every compute action each rank ran
// (kind, stage, microbatch, start and end in ms) and the receive/send waits
// longer than 0.5 ms, plus the schedule's own per-rank action list.
//
// Everything the figure reports is computed here from those records: each
// rank's idle fraction, the peak number of microbatch activations each rank
// held, and the action order. A second, separately written replay of the
// schedule's action list under equal action costs and zero communication time
// gives the idealized timeline (pp_sim.py is the Python counterpart).

import data from "../../../../../../content/ml/training-systems/distributed/pipeline-schedules/timelines.json";

export type Kind = "F" | "I" | "W" | "B";
/** [kind, stage, microbatch, start ms, end ms] */
export type Ev = [Kind, number, number, number, number];

export interface Lane {
  ev: Ev[];
  waits: [number, number][];
}

export interface Sched {
  id: string;
  name: string;
  p: number;
  m: number;
  v: number;
  placement: "loop" | "v";
  actions: string[][];
  /** Only for 1F1B: the list as torch 2.15 reports it, before the fix described in analyze.py. */
  actionsReported?: string[][];
  lanes: Lane[];
  closedIdle: number | null;
}

export const SCHEDULES = (data as { schedules: Sched[] }).schedules;

export function byId(id: string): Sched {
  return SCHEDULES.find((s) => s.id === id) ?? SCHEDULES[0];
}

/**
 * Peak number of live (stage, microbatch) activations on one rank. An
 * activation is live from the end of its F to the end of its B, or of its W
 * when the backward was split into I and W (the rule of torch's
 * analyze_pipeline_activation_liveness). Counted at action ends.
 */
export function peakInflight(ev: Ev[]): number {
  const split = new Set(ev.filter((e) => e[0] === "I").map((e) => `${e[1]}:${e[2]}`));
  const sorted = [...ev].sort((a, b) => a[4] - b[4]);
  let live = 0;
  let peak = 0;
  for (const [k, s, mb] of sorted) {
    if (k === "F") live += 1;
    else if (k === "B" || (k === "W" && split.has(`${s}:${mb}`))) live -= 1;
    peak = Math.max(peak, live);
  }
  return peak;
}

export interface Metrics {
  t0: number;
  t1: number;
  span: number;
  busy: number[];
  idle: number[];
  idleMean: number;
  /** Peak in-flight microbatches per rank, in units of one rank's whole share (chunks / v). */
  peak: number[];
}

export function metrics(lanes: Lane[], v: number): Metrics {
  const all = lanes.flatMap((l) => l.ev);
  const t0 = Math.min(...all.map((e) => e[3]));
  const t1 = Math.max(...all.map((e) => e[4]));
  const span = t1 - t0;
  const busy = lanes.map((l) => l.ev.reduce((acc, e) => acc + (e[4] - e[3]), 0));
  const idle = busy.map((b) => 1 - b / span);
  return {
    t0,
    t1,
    span,
    busy,
    idle,
    idleMean: idle.reduce((a, b) => a + b, 0) / idle.length,
    peak: lanes.map((l) => peakInflight(l.ev) / v),
  };
}

export const actionName = (e: Ev) => `${e[1]}${e[0]}${e[2]}`;

/** The order in which each rank ran its compute actions. */
export function recordedOrder(s: Sched): string[][] {
  return s.lanes.map((l) => l.ev.map(actionName));
}

const ACT = /^(\d+)([FIWB])(\d+)$/;

export function parse(a: string): [number, Kind, number] {
  const m = ACT.exec(a);
  if (!m) throw new Error(`bad action ${a}`);
  return [Number(m[1]), m[2] as Kind, Number(m[3])];
}

/**
 * List-schedule replay: each rank runs its actions in order; an action starts
 * when the rank is free and its dependency has finished (F(s) after F(s - 1);
 * I or B of s after I or B of s + 1, or after F(s) on the last stage; W after
 * I). Communication takes no time.
 */
export function simulate(actions: string[][], nStages: number, cost: (rank: number, k: Kind, stage: number) => number): { lanes: Lane[]; makespan: number } {
  const p = actions.length;
  const seqs = actions.map((a) => a.map(parse));
  const next = new Array(p).fill(0);
  const free = new Array(p).fill(0);
  const end = new Map<string, number>();
  const lanes: Lane[] = actions.map(() => ({ ev: [], waits: [] }));
  const deps = (s: number, k: Kind, mb: number): string[] | null => {
    if (k === "F") return s === 0 ? null : [`${s - 1}F${mb}`];
    if (k === "I" || k === "B") return s === nStages - 1 ? [`${s}F${mb}`] : [`${s + 1}I${mb}`, `${s + 1}B${mb}`];
    return [`${s}I${mb}`];
  };
  let progress = true;
  while (progress) {
    progress = false;
    for (let r = 0; r < p; r++) {
      while (next[r] < seqs[r].length) {
        const [s, k, mb] = seqs[r][next[r]];
        const d = deps(s, k, mb);
        let tDep = 0;
        if (d) {
          const hit = d.map((x) => end.get(x)).filter((x): x is number => x !== undefined);
          if (!hit.length) break;
          tDep = hit[0];
        }
        const start = Math.max(free[r], tDep);
        const fin = start + cost(r, k, s);
        end.set(`${s}${k}${mb}`, fin);
        free[r] = fin;
        lanes[r].ev.push([k, s, mb, start, fin]);
        next[r] += 1;
        progress = true;
      }
    }
  }
  if (next.some((n, r) => n < seqs[r].length)) throw new Error("deadlock");
  return { lanes, makespan: Math.max(...lanes.flatMap((l) => l.ev.map((e) => e[4]))) };
}

/** Equal costs per stage chunk: F = I = W = 1, B = I + W = 2 (the papers' convention). */
export const unitCost = (_r: number, k: Kind) => (k === "B" ? 2 : 1);

export function unitSim(s: Sched) {
  const sim = simulate(s.actions, s.p * s.v, unitCost);
  return { ...sim, metrics: metrics(sim.lanes, s.v) };
}

/** Which global stages each rank holds. */
export function stagesOf(s: Sched, rank: number): number[] {
  const n = s.p * s.v;
  if (s.v === 1) return [rank];
  return s.placement === "loop" ? Array.from({ length: s.v }, (_, k) => rank + k * s.p) : [rank, n - 1 - rank];
}

/**
 * Closed-form idle fraction of the makespan with equal per-chunk costs
 * (t_F = t_I = t_W per rank share), for one step that ends in a
 * synchronised optimizer step: GPipe and 1F1B (p - 1)/(m + p - 1);
 * interleaved and looped BFS (p - 1)/(v m + p - 1); ZB-H1 (Qi et al. 2024,
 * Table 2) idle (p - 1)(t_F + t_I - t_W) against busy m (t_F + t_I + t_W).
 * The schedules the papers call zero-bubble (ZB-V, interleaved ZB,
 * DualPipeV) get the start-up bound instead: the rank that holds stage p - 1
 * cannot start before p - 1 chunk forwards, (p - 1) t_F / v.
 */
export const STARTUP_BOUND = new Set(["zbv", "interleavedzb", "dualpipev"]);

export function closedIdle(id: string, p: number, m: number, v: number): number | null {
  const busy = 3 * m;
  let idle: number;
  if (id === "gpipe" || id === "1f1b") idle = 3 * (p - 1);
  else if (id === "interleaved" || id === "loopedbfs") idle = (3 * (p - 1)) / v;
  else if (id === "zb1p") idle = p - 1;
  else if (STARTUP_BOUND.has(id)) idle = (p - 1) / v;
  else return null;
  return idle / (busy + idle);
}

/** Closed-form peak in-flight microbatches on rank i (rank-share units), where one is standard. */
export function closedPeak(id: string, p: number, m: number, v: number, i: number): number | null {
  if (id === "gpipe" || id === "loopedbfs") return m;
  if (id === "1f1b") return Math.min(p - i, m);
  // ZB-H1 p M_B (Qi et al. 2024, Table 2); V-ZB M (Qi et al. 2024b, Table 1);
  // DualPipeV PP + 1 chunks with PP = 2p stages (DeepSeek-V3 Table 2).
  if (id === "zb1p" || id === "zbv") return p;
  if (id === "dualpipev") return p + 0.5;
  if (id === "interleaved") {
    const rounds = Math.max(1, Math.floor(m / p));
    const perRound = m / rounds;
    const warm = Math.min((v - 1) * perRound + 2 * (p - 1 - i), m * v);
    return (warm < m * v ? warm + 1 : warm) / v;
  }
  return null;
}
