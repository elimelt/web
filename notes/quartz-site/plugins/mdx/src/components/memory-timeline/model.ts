// Replay of recorded memory timelines, free of the DOM. The data are real:
// content/ml/training-systems/distributed/memory-of-a-training-step/
// timeline.py ran one training step of a 4-layer Llama-style model (autocast
// BF16, FP32 parameters, Adam) on CPU under a TorchDispatchMode that records
// every storage allocation and free, and kept, out of every bucket of
// consecutive events, the one with the most live bytes.

import data from "../../../../../../content/ml/training-systems/distributed/memory-of-a-training-step/timeline-figure.json";

export type Shape = "short" | "long";
export type Mode = "none" | "selective" | "full";
export const SHAPES: Shape[] = ["short", "long"];
export const MODES: Mode[] = ["none", "selective", "full"];

export type Cat = "param" | "opt" | "grad" | "wcopy" | "act" | "recomp" | "temp";
export const CATS = data.categories as Cat[];
export const PHASES = data.phases as string[];
export const KIB: number = data.kib;
export const CONFIG = data.config as { V: number; h: number; a: number; g: number; f: number; L: number };

export const CAT_NAMES: Record<Cat, string> = {
  param: "parameters (FP32)",
  opt: "Adam state",
  grad: "gradients (FP32)",
  wcopy: "BF16 weight copies",
  act: "activations",
  recomp: "recomputed activations",
  temp: "temporaries",
};

export interface Point {
  event: number;
  phase: string;
  layer: number;
  recomputing: boolean;
  label: string;
  op: string;
  kib: number[]; // one per category, in KiB
  total: number; // exact live bytes recorded at this event
}

export interface Run {
  shape: Shape;
  mode: Mode;
  events: number;
  peak: number;
  peakIndex: number;
  endForward: number;
  actEndForward: number;
  b: number;
  s: number;
  points: Point[];
}

type RawRun = (typeof data.runs)[keyof typeof data.runs];

export function run(shape: Shape, mode: Mode): Run {
  const r = (data.runs as Record<string, RawRun>)[`${shape}/${mode}`];
  const n = CATS.length;
  const points = (r.points as number[][]).map((p) => ({
    event: p[0],
    phase: PHASES[p[1]],
    layer: p[2],
    recomputing: p[3] === 1,
    label: data.texts[p[4]],
    op: data.texts[p[5]],
    kib: p.slice(6, 6 + n),
    total: p[6 + n],
  }));
  return {
    shape,
    mode,
    events: r.events,
    peak: r.peak,
    peakIndex: r.peak_index,
    endForward: r.end_forward,
    actEndForward: r.act_end_forward,
    b: r.b,
    s: r.s,
    points,
  };
}

/** The height of the stack the figure draws at a point, in bytes. */
export const stackBytes = (p: Point): number => p.kib.reduce((x, y) => x + y, 0) * KIB;

/** The kept event nearest to an event index. */
export function nearest(r: Run, event: number): Point {
  const ps = r.points;
  let lo = 0;
  let hi = ps.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ps[mid].event <= event) lo = mid;
    else hi = mid;
  }
  return Math.abs(ps[lo].event - event) <= Math.abs(ps[hi].event - event) ? ps[lo] : ps[hi];
}

export const pointAt = (r: Run, event: number): Point | undefined => r.points.find((p) => p.event === event);

/** Contiguous event ranges of each phase, from the kept points. */
export function phaseSpans(r: Run): { phase: string; start: number; end: number }[] {
  const spans: { phase: string; start: number; end: number }[] = [];
  for (const p of r.points) {
    const last = spans[spans.length - 1];
    if (last && last.phase === p.phase) last.end = p.event;
    else {
      if (last) last.end = p.event;
      spans.push({ phase: p.phase, start: p.event, end: p.event });
    }
  }
  return spans;
}

/** Largest stack over the three checkpointing modes of one shape, for a shared y axis. */
export function yMax(shape: Shape): number {
  return Math.max(...MODES.map((m) => run(shape, m).points.reduce((x, p) => Math.max(x, p.total, stackBytes(p)), 0)));
}

/**
 * Bytes of forward-created tensors alive at the end of the forward pass,
 * derived per operation for this model (fused RMSNorm saving its FP32 input
 * and rstd, SDPA with grouped-query attention, SwiGLU, autocast BF16).
 */
export function analyticActivations(mode: Mode, b: number, s: number, c = CONFIG): number {
  const { h, a, g, f, L, V } = c;
  const sbh = s * b * h;
  const sb = s * b;
  let perLayer: number;
  if (mode === "none") perLayer = sbh * (22 + (4 * g) / a) + 8 * sb * f + 4 * a * sb + 8 * sb;
  else if (mode === "selective") perLayer = sbh * (12 + (4 * g) / a) + 4 * sb * f + 4 * a * sb;
  else perLayer = 4 * sbh;
  const d = h / a;
  const outside = 16 * sb + 4 * s * d + 4 * sbh + 4 * sb + 2 * sbh + 4 * sb * V + 8;
  return L * perLayer + outside;
}
