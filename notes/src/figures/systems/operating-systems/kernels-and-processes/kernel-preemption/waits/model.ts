// What the recordings say, without a DOM. waits.json comes from waits.py: one
// boot of a kernel per run, 94 calls in each, the timer 100 µs later every time.

import data from "../../../../../../../content/systems/operating-systems/kernels-and-processes/kernel-preemption-experiments/waits.json" with { type: "json" };

export type Kernel = "none" | "voluntary" | "full" | "lazy";
export type Task = "ordinary" | "realtime";
/** When the timer fired, how long the woken task waited, what let it in, what the call was doing. */
export type Row = [at: number, wait: number, rule: string, phase: string];
export interface Run { ends: number; ticks: number[]; median: number; max: number; rows: Row[] }

/** Bits of checks.patch. */
export const COPY = 1;
export const BETWEEN = 2;
export const RELEASE = 4;
export const PREEMPT_OFF = 8;

export const RUNS = data as unknown as Record<string, Run>;

/** An ordinary task asks like a real-time one except under lazy, so the other kernels were recorded with a real-time task. */
export const pick = (kernel: Kernel, task: Task, tried: number): Run => RUNS[`${kernel}.${kernel === "lazy" && task === "ordinary" ? "fair" : "rt"}.${tried}`];

/** The end of the wait, on the call's clock. */
export const arrival = (r: Row): number => r[0] + r[1];

/** Polylines [time, wait]: along a tooth to the switch that ends it, and level where one wait is like the next. */
export function lines(rows: Row[]): [number, number][][] {
  const out: [number, number][][] = [];
  const floor = Math.min(...rows.map((r) => r[1]));
  let line: [number, number][] = [];
  let falling = false;
  rows.forEach((r, i) => {
    const next = rows[i + 1];
    line.push([r[0], r[1]]);
    const level = next && Math.abs(next[1] - r[1]) < 14;
    const same = next && Math.abs(arrival(next) - arrival(r)) < 14;
    if (level || same) {
      falling = Boolean(same);
      return;
    }
    if (falling && r[1] > floor) line.push([arrival(r) - floor, floor]);
    out.push(line);
    line = [];
    falling = false;
  });
  return out;
}

/** Stretches of the call by what it was doing: pin, copy or release. What comes before the first pin counts as pin. */
export function phases(run: Run): { name: string; from: number; to: number }[] {
  const out: { name: string; from: number; to: number }[] = [];
  for (const [at, , , doing] of run.rows) {
    const last = out.at(-1);
    const name = last ? doing : "pin";
    if (last?.name === name) last.to = at + 50;
    else out.push({ name, from: last ? last.to : 0, to: at + 50 });
  }
  if (out.length) out.at(-1)!.to = run.ends;
  return out;
}

const RULES: Record<string, string> = { check: "cond_resched()", interrupt: "end of an interrupt", enable: "preempt_enable()", user: "return to user space" };

/** The rules that let the task in, most frequent first. */
export function letIn(run: Run): [rule: string, times: number][] {
  const n = new Map<string, number>();
  for (const r of run.rows) n.set(r[2], (n.get(r[2]) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([k, v]) => [RULES[k] ?? k, v]);
}
