// What the reader does to the machine: every change is followed by a stretch of
// running, and the chart keeps the last twelve stretches.

import { Machine, type Policy, type Program } from "./model.ts";
import { queue } from "./programs.ts";

export const STRETCH = 10_000_000;
export const SAMPLES = 10;
export const KEPT = 12;
export const SLOW = 10_000;
export const FAST = 5_000;

export interface Stretch {
  running: number;
  /** Share of the time the processor worked, for each tenth of the stretch, in percent. */
  work: number[];
  /** What was changed before it, if that wasn't letting one in or out. */
  note: string;
}

export interface View {
  stretches: Stretch[];
  jobs: { name: string; running: boolean; held: number; need: number }[];
  policy: Policy;
  fast: boolean;
}

export const share = (s: Stretch): number => Math.round(s.work.reduce((a, b) => a + b, 0) / s.work.length);

export class Session {
  readonly machine: Machine;
  private readonly stretches: Stretch[] = [];

  constructor(programs: Program[]) {
    this.machine = new Machine(queue(programs, { runs: Infinity }));
  }

  /** Lets program i in, or takes it out. */
  toggle(i: number): void {
    const job = this.machine.jobs[i];
    if (job.running) this.machine.remove(job);
    else this.machine.admit(job);
  }

  /** Makes `n` programs run: the first in the queue come in, the last ones go out. */
  running(n: number): void {
    const { jobs } = this.machine;
    let now = jobs.filter((j) => j.running).length;
    for (let i = 0; i < jobs.length && now < n; i++) {
      if (jobs[i].running) continue;
      this.toggle(i);
      now++;
    }
    for (let i = jobs.length - 1; i >= 0 && now > n; i--) {
      if (!jobs[i].running) continue;
      this.toggle(i);
      now--;
    }
  }

  set fast(on: boolean) {
    this.machine.settings.fault = on ? FAST : SLOW;
  }

  stretch(note = ""): void {
    const m = this.machine;
    const work: number[] = [];
    const from = m.now;
    for (let k = 1; k <= SAMPLES; k++) {
      const before = m.worked;
      m.run(from + (k * STRETCH) / SAMPLES);
      work.push(Math.round((100 * SAMPLES * (m.worked - before)) / STRETCH));
    }
    this.stretches.push({ running: m.jobs.filter((j) => j.running).length, work, note });
    if (this.stretches.length > KEPT) this.stretches.shift();
  }

  view(): View {
    const m = this.machine;
    return {
      stretches: this.stretches.map((s) => ({ ...s })),
      jobs: m.jobs.map((j) => ({ name: j.program.name, running: j.running, held: j.held, need: j.running ? j.need(m.settings.window) : 0 })),
      policy: m.policy,
      fast: m.settings.fault === FAST,
    };
  }
}

/** The page opens on a machine that let in one program after another until nine ran. */
export const OPENING = 9;
export function* opening(programs: Program[]): Generator<void, Session> {
  const s = new Session(programs);
  for (let n = 1; n <= OPENING; n++) {
    s.running(n);
    s.stretch();
    yield;
  }
  return s;
}
export function opened(programs: Program[]): Session {
  const run = opening(programs);
  for (;;) {
    const r = run.next();
    if (r.done) return r.value;
  }
}
