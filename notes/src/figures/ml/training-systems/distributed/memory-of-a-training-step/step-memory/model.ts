// One recorded training step at eight batch sizes and with three forms of
// Adam. batches.json comes from batches.py; nothing here is interpolated.

import data from "../../../../../../../content/ml/training-systems/distributed/memory-of-a-training-step/batches.json" with { type: "json" };

export type Kind = "loop" | "foreach" | "fused";
export interface State {
  batch: number;
  kind: Kind;
}
export interface Peak {
  batch: number;
  /** Bytes. */
  total: number;
  groups: number[];
  phase: string;
  /** Where on the axis, 0 to 1. */
  x: number;
}

export const DATA = data;
export const BATCHES = data.batches.map((b) => b.batch);
export const START: State = { batch: 4, kind: "loop" };
export const MiB = 2 ** 20;
/** Top of the scale in MiB, the same for every state. */
export const TOP = 600;

/** The recording with Adam's loop sets the axis: each phase is as wide as its share of the operations. */
const events = data.events + data.updates.loop.events;
export const FORWARD_ENDS = data.index[data.phase.lastIndexOf(1)] / events;
export const UPDATE_STARTS = data.events / events;

/** What is alive from x on, until the next point: four groups in KiB. */
export function curve({ batch, kind }: State): { x: number; live: number[] }[] {
  const b = BATCHES.indexOf(batch);
  const u = data.updates[kind];
  return [
    ...data.index.map((i, k) => ({ x: i / events, live: data.batches[b].live[k] })),
    ...u.index.map((i, k) => ({ x: UPDATE_STARTS + (i / u.events) * (1 - UPDATE_STARTS), live: u.live[b][k] })),
  ];
}

export function peak(s: State): Peak {
  const p = data.peaks.find((q) => q.kind === s.kind && q.batch === s.batch)!;
  const sum = (v: number[]) => v.reduce((a, n) => a + n, 0);
  const at = curve(s).reduce((a, c) => (sum(c.live) > sum(a.live) ? c : a));
  return { batch: s.batch, total: p.peak, groups: p.groups, phase: p.phase, x: at.x };
}

/** Peaks that fall on the same spot share one mark. */
export function marks(kind: Kind, batches: number[]): Peak[][] {
  const out: Peak[][] = [];
  for (const batch of [...batches].sort((a, b) => a - b)) {
    const p = peak({ batch, kind });
    const same = out.find(([q]) => Math.abs(q.total - p.total) < MiB && Math.abs(q.x - p.x) < 0.02);
    if (same) same.push(p);
    else out.push([p]);
  }
  return out;
}
