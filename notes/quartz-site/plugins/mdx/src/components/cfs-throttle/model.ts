// A simulation of CFS bandwidth control (kernel/sched/fair.c) for one burst of
// T threads, each on its own CPU, that each need W ms of CPU time. Times are in
// milliseconds.
//
//   - The cgroup's global pool is refilled once per period to
//     min(left + quota, quota + burst) by the period timer
//     (__refill_cfs_bandwidth_runtime).
//   - Each CPU draws runtime from the pool in slices of
//     sched_cfs_bandwidth_slice_us (5 ms by default) (assign_cfs_rq_runtime).
//   - A CPU whose local runtime is used up while the pool is empty is
//     throttled until the next refill (throttle_cfs_rq / distribute_cfs_runtime).
//   - A CPU that goes idle returns its unused local runtime to the pool
//     (return_cfs_rq_runtime; the kernel keeps 1 ms back, ignored here).
//
// The burst starts `phase` ms after a refill. It is a simulation: thread
// creation, timer latency and the 1 ms the kernel keeps per CPU are not
// modelled. No DOM access: render.ts and the tests run it in Node.

export interface Config {
  threads: number;
  /** CPU time each thread needs, ms. */
  work: number;
  /** cpu.max quota and period (cfs_quota_us, cfs_period_us), ms. */
  quota: number;
  period: number;
  /** cpu.max.burst (cfs_burst_us), ms. */
  burst: number;
  /** Per-CPU runtime slice, ms. */
  slice: number;
}

export type State = "run" | "throttled";
export interface Segment {
  thread: number;
  start: number;
  end: number;
  state: State;
}

export interface Trace {
  /** Wall time from the start of the burst until the last thread finishes. */
  wall: number;
  segments: Segment[];
  /** Times of the period refills that fell inside the burst. */
  refills: number[];
  /** [time, pool ms] after each step where the pool changed. */
  pool: [number, number][];
  /** Number of periods in which at least one CPU was throttled (cpu.stat nr_throttled). */
  throttledPeriods: number;
}

export const DT = 0.02;

export function simulate(c: Config, phase: number, dt = DT): Trace {
  const T = c.threads;
  let pool = c.quota + c.burst;
  const local = new Array<number>(T).fill(0);
  const need = new Array<number>(T).fill(c.work);
  const done = new Array<number | null>(T).fill(null);
  const state = new Array<State | null>(T).fill(null);
  const since = new Array<number>(T).fill(0);
  const segments: Segment[] = [];
  const refills: number[] = [];
  const poolTrace: [number, number][] = [[0, pool]];
  const throttled = new Set<number>();
  let next = c.period - (((phase % c.period) + c.period) % c.period);
  let t = 0;
  const flip = (i: number, s: State | null, at: number) => {
    if (state[i] === s) return;
    if (state[i] !== null && at > since[i]) segments.push({ thread: i, start: since[i], end: at, state: state[i] as State });
    if (s === "throttled") throttled.add(Math.floor((at + phase) / c.period + 1e-9));
    state[i] = s;
    since[i] = at;
  };
  // A burst whose total demand exceeds what the pool can ever hold still ends,
  // because each refill adds quota > 0; guard against a zero quota anyway.
  const limit = c.quota > 0 ? 100 * (c.work * T / c.quota + 2) * c.period : 0;
  while (done.some((d) => d === null)) {
    if (t > limit) throw new Error("burst does not finish");
    if (t >= next - 1e-9) {
      pool = Math.min(pool + c.quota, c.quota + c.burst);
      refills.push(next);
      poolTrace.push([t, pool]);
      next += c.period;
    }
    for (let i = 0; i < T; i++) {
      if (done[i] !== null) continue;
      if (local[i] <= 1e-12) {
        const g = Math.min(c.slice, pool);
        if (g > 0) {
          pool -= g;
          local[i] += g;
          poolTrace.push([t, pool]);
        }
      }
      if (local[i] > 1e-12) {
        flip(i, "run", t);
        const r = Math.min(dt, local[i], need[i]);
        local[i] -= r;
        need[i] -= r;
        if (need[i] <= 1e-9) {
          done[i] = t + r;
          flip(i, null, t + r);
          pool += local[i];
          local[i] = 0;
          poolTrace.push([t + r, pool]);
        }
      } else flip(i, "throttled", t);
    }
    t += dt;
  }
  return { wall: Math.max(...(done as number[])), segments, refills, pool: poolTrace, throttledPeriods: throttled.size };
}

/** Wall times for `n` start phases spread evenly over one period. */
export function wallsOverPhase(c: Config, n = 100, dt = 0.05): number[] {
  const out: number[] = [];
  for (let k = 0; k < n; k++) out.push(simulate(c, ((k + 0.5) * c.period) / n, dt).wall);
  return out;
}

export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[i];
}

export interface Preset {
  title: string;
  config: Config;
  /** Name of the measured configuration in cfs.jsonl. */
  measured: string;
  /** Phase the figure opens on, ms after a refill. */
  phase: number;
}

const base = { threads: 4, work: 30, burst: 0, slice: 5 };

export const PRESETS: Record<string, Preset> = {
  limit1: { title: "limits.cpu: 1, period 100 ms", config: { ...base, quota: 100, period: 100 }, measured: "lim1-T4", phase: 10 },
  limit2: { title: "limits.cpu: 2, period 100 ms", config: { ...base, quota: 200, period: 100 }, measured: "lim2-T4", phase: 10 },
  half: { title: "limits.cpu: 500m, period 100 ms", config: { ...base, quota: 50, period: 100 }, measured: "lim0.5-T4", phase: 10 },
  period10: { title: "limits.cpu: 1, period 10 ms", config: { ...base, quota: 10, period: 10 }, measured: "lim1-T4-p10ms", phase: 1 },
  burst: { title: "limits.cpu: 1, period 100 ms, burst 100 ms", config: { ...base, quota: 100, period: 100, burst: 100 }, measured: "lim1-T4-burst100ms", phase: 10 },
};
