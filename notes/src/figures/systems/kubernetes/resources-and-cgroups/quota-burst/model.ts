// One burst of work under a CPU limit: threads that start together, each on a
// CPU of its own. The kernel's rule, as kernel/sched/fair.c has it: the group's
// budget is refilled once a period, a CPU takes it in slices of 5 ms, and a CPU
// that finds the budget empty stops until the refill. Times in milliseconds.

export interface Limit {
  /** CPU time per period; Infinity for no limit. */
  quota: number;
  period: number;
  /** Unused budget that may be carried over (cpu.max.burst). */
  burst: number;
}
export interface Run {
  from: number;
  to: number;
}

const SLICE = 5;
const EPS = 1e-9;

/** When each thread runs. `phase` is how long ago the budget was last refilled when the burst starts. */
export function simulate(threads: number, work: number, { quota, period, burst }: Limit, phase = 0): Run[][] {
  const runs: Run[][] = Array.from({ length: threads }, () => []);
  const need = Array<number>(threads).fill(work);
  const free = Array<number>(threads).fill(0);
  let pool = quota + burst;
  let refill = period - phase;
  for (;;) {
    // The CPU that is next to ask for a slice.
    let cpu = -1;
    for (let i = 0; i < threads; i++) if (need[i] > EPS && (cpu < 0 || free[i] < free[cpu] - EPS)) cpu = i;
    if (cpu < 0) return runs;
    while (free[cpu] >= refill - EPS) {
      pool = Math.min(pool + quota, quota + burst);
      refill += period;
    }
    if (pool <= EPS) {
      // Throttled. Every CPU that finds the budget empty waits for the same refill.
      free[cpu] = refill;
      continue;
    }
    const got = Math.min(SLICE, pool, need[cpu]);
    pool -= got;
    const from = free[cpu];
    const to = from + got;
    const last = runs[cpu].at(-1);
    if (last && last.to > from - EPS) last.to = to;
    else runs[cpu].push({ from, to });
    need[cpu] -= got;
    free[cpu] = to;
  }
}

export const finish = (runs: Run[][]): number => Math.max(...runs.map((r) => r.at(-1)!.to));

/** The measured settings: four CPUs, 30 ms of CPU per thread. */
export const WORK = 30;
export const CPUS = 4;
export const THREADS = [1, 2, 4] as const;
export const LIMITS = ["none", "2", "1", "500m"] as const;
export type Setting = { threads: number; limit: string; kernel?: "short" | "burst" };

export function limitOf(s: Setting): Limit {
  if (s.limit === "none") return { quota: Infinity, period: 100, burst: 0 };
  const cpus = s.limit === "500m" ? 0.5 : Number(s.limit);
  if (s.kernel === "short") return { quota: cpus * 10, period: 10, burst: 0 };
  return { quota: cpus * 100, period: 100, burst: s.kernel === "burst" ? 100 : 0 };
}

export const keyOf = (s: Setting): string => `${s.threads}/${s.limit}${s.kernel ? `/${s.kernel}` : ""}`;
export function settingOf(key: string): Setting {
  const [threads, limit, kernel] = key.split("/");
  return { threads: Number(threads), limit, ...(kernel && { kernel: kernel as "short" | "burst" }) };
}
export const START: Setting = { threads: 4, limit: "1" };

export function quantile(sorted: number[], q: number): number {
  const at = q * (sorted.length - 1);
  const i = Math.floor(at);
  return sorted[i] + (sorted[Math.min(i + 1, sorted.length - 1)] - sorted[i]) * (at - i);
}
