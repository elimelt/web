// When each Linux preemption model lets a woken task take the CPU from a task
// that is running ("the hog"). Times are in microseconds. The rules follow
// kernel/sched/core.c and Documentation/scheduler/sched-preemption.rst:
//
//   none       TIF_NEED_RESCHED is acted on at return to user space and at
//              cond_resched(); interrupt exit into the kernel never preempts,
//              and preempt_enable() never calls the scheduler.
//   voluntary  as none, and every might_sleep() site is also a cond_resched().
//   full       any return from interrupt into preemptible kernel code, and the
//              preempt_enable() that ends a non-preemptible section, preempt;
//              cond_resched() is a no-op.
//   lazy       as full when an RT or deadline task wakes; a fair-class wakeup
//              sets TIF_NEED_RESCHED_LAZY instead, which only the return to
//              user space acts on until the next tick turns it into
//              TIF_NEED_RESCHED.
//   rt         as full, and code holding a spinlock_t (a sleeping lock under
//              PREEMPT_RT) is preemptible; raw spinlocks are not.
//
// No DOM access: the tests and render.ts run this in Node.

export type Kind = "user" | "kernel" | "spin" | "raw";
export type Model = "none" | "voluntary" | "full" | "lazy" | "rt";
export type Reason = "irq-user" | "irq-kernel" | "tick" | "return-user" | "preempt-enable" | "cond_resched" | "might_sleep";
export const MODELS: Model[] = ["none", "voluntary", "full", "lazy", "rt"];

export interface Scenario {
  /** [start, end, kind], contiguous from 0; the hog is in user space after the last end. */
  segments: [number, number, Kind][];
  /** cond_resched() calls and might_sleep() sites in kernel code. */
  points: [number, "cond" | "sleep"][];
  /** Scheduler tick period and the time of one tick. */
  tick: number;
  tick0: number;
  /** When the other task is woken, and its scheduling class. */
  wake: number;
  cls: "rt" | "fair";
}

export interface Outcome {
  model: Model;
  /** The flag the wakeup set: N for TIF_NEED_RESCHED, L for TIF_NEED_RESCHED_LAZY. */
  flag: "N" | "L";
  /** When the hog was switched out, and the code path that did it. */
  at: number;
  reason: Reason;
  /** Under lazy, when a tick promoted L to N before the switch (else null). */
  promoted: number | null;
}

export const horizon = (s: Scenario): number => (s.segments.length ? s.segments[s.segments.length - 1][1] : 0);

export function kindAt(s: Scenario, t: number): Kind {
  for (const [a, b, k] of s.segments) if (a <= t && t < b) return k;
  return "user";
}

function preemptibleKernel(kind: Kind, model: Model): boolean {
  return kind === "kernel" || (kind === "spin" && model === "rt");
}

/** The next tick strictly after t. */
export function nextTick(s: Scenario, t: number): number {
  const k = Math.floor((t - s.tick0) / s.tick) + 1;
  return s.tick0 + k * s.tick;
}

export function outcome(s: Scenario, model: Model): Outcome {
  const w = s.wake;
  let flag: "N" | "L" = s.cls === "fair" && model === "lazy" ? "L" : "N";
  const fullLike = model === "full" || model === "lazy" || model === "rt";
  const done = (at: number, reason: Reason, promoted: number | null = null): Outcome => ({ model, flag: s.cls === "fair" && model === "lazy" ? "L" : "N", at, reason, promoted });
  let promoted: number | null = null;

  // Candidate instants after the wakeup, in time order. At one instant the
  // interrupt exit (wakeup or tick) is handled first, then a section
  // boundary, then an explicit preemption point.
  const times = new Set<number>([w]);
  const end = horizon(s);
  for (const [a] of s.segments) if (a > w) times.add(a);
  if (end > w) times.add(end);
  for (const [t] of s.points) if (t >= w) times.add(t);
  for (let t = nextTick(s, w); t <= Math.max(end, w); t += s.tick) times.add(t);
  const order = [...times].sort((x, y) => x - y);

  for (const t of order) {
    const k = kindAt(s, t);
    const isTick = t > w && Math.abs(((t - s.tick0) % s.tick + s.tick) % s.tick) < 1e-9;
    if (isTick && flag === "L") {
      flag = "N";
      promoted = t;
    }
    if (t === w || isTick) {
      if (k === "user") return done(t, "irq-user", promoted);
      if (flag === "N" && fullLike && preemptibleKernel(k, model)) return done(t, t === w ? "irq-kernel" : "tick", promoted);
    }
    if (t > w) {
      const prev = kindBefore(s, t);
      if (prev !== k) {
        if (k === "user") return done(t, "return-user", promoted);
        if (flag === "N" && fullLike && !preemptibleKernel(prev, model) && preemptibleKernel(k, model)) return done(t, "preempt-enable", promoted);
      }
    }
    if (k === "kernel" && flag === "N") {
      const here = s.points.filter(([pt]) => pt === t).map(([, p]) => p);
      if ((model === "none" || model === "voluntary") && here.includes("cond")) return done(t, "cond_resched", promoted);
      if (model === "voluntary" && here.includes("sleep")) return done(t, "might_sleep", promoted);
    }
    if (t >= end) return done(t, "return-user", promoted);
  }
  return done(Math.max(end, w), "return-user", promoted);
}

/** The kind of the section that ends at t (the hog's state just before t). */
function kindBefore(s: Scenario, t: number): Kind {
  for (const [a, b, k] of s.segments) if (a < t && t <= b) return k;
  return "user";
}

export const REASONS: Record<Reason, string> = {
  "irq-user": "interrupt return to user space",
  "irq-kernel": "interrupt return into the kernel",
  tick: "tick: interrupt return into the kernel",
  "return-user": "system call return to user space",
  "preempt-enable": "preempt_enable() at the end of the locked section",
  cond_resched: "cond_resched()",
  might_sleep: "might_sleep() site",
};

/** Preset scenarios placed in the note. Durations come from the measurements beside it. */
export const PRESETS: Record<string, Omit<Scenario, "wake"> & { wake: number; window: number; title: string }> = {
  // process_vm_readv() of 4 MiB remote iovecs: each 1024-page batch is pinned
  // (GUP calls cond_resched() per page, about a tenth of the batch, drawn here
  // as one point at its start) and then copied with no preemption point; one
  // batch took about 730 us here.
  syscall: {
    title: "RT task wakes while the hog copies memory in process_vm_readv()",
    segments: [[0, 300, "user"], [300, 3220, "kernel"], [3220, 3700, "user"]],
    points: [[300, "cond"], [300, "sleep"], [1030, "cond"], [1030, "sleep"], [1760, "cond"], [1760, "sleep"], [2490, "cond"], [2490, "sleep"]],
    tick: 4000, tick0: 3900, wake: 1100, cls: "rt", window: 3700,
  },
  // A fair-class task wakes during a long system call (fork() of a process
  // with 1 GiB of populated memory took 11 ms here) that calls cond_resched()
  // once per millisecond.
  lazy: {
    title: "Fair task wakes while the hog is in a long system call",
    segments: [[0, 200, "user"], [200, 6200, "kernel"], [6200, 6600, "user"]],
    points: [[1200, "cond"], [2200, "cond"], [3200, "cond"], [4200, "cond"], [5200, "cond"]],
    tick: 4000, tick0: 3700, wake: 1500, cls: "fair", window: 6600,
  },
  // The hog holds a spinlock_t for 1 ms (long for a lock; typical hold times
  // are microseconds), then reaches a might_sleep() site and a cond_resched().
  lock: {
    title: "RT task wakes while the hog holds a spinlock",
    segments: [[0, 200, "user"], [200, 600, "kernel"], [600, 1600, "spin"], [1600, 2300, "kernel"], [2300, 2700, "user"]],
    points: [[1800, "sleep"], [2100, "cond"]],
    tick: 4000, tick0: 3900, wake: 900, cls: "rt", window: 2700,
  },
};
