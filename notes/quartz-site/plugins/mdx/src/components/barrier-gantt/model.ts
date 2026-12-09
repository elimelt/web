// A bulk-synchronous program (threads that run S supersteps of equal work,
// separated by a barrier) scheduled on two CPUs beside other load, under four
// policies:
//
//   block  per-CPU round robin with quantum q; a thread that reaches the
//          barrier early sleeps and gives up its CPU;
//   spin   the same, but an early thread busy-waits, keeping its CPU until its
//          quantum ends;
//   gang   the programs take turns in slots of length q, each slot giving one
//          program every CPU;
//   space  each program gets its own CPU and runs one thread on it, doing the
//          work of all its threads.
//
// Time is counted in integer ticks of 0.05 ms so that the simulation is exact;
// a superstep is W = 20 ticks (1 ms of CPU). No DOM access here: render.ts,
// client.ts and the tests all call run().

export const TICK_MS = 0.05;
export const W = 20; // ticks of work per thread per superstep
export const STEPS = 8;
export const CPUS = 2;

export type Policy = "block" | "spin" | "gang" | "space";
export type Kind = "run" | "spin";

export interface Preset {
  label: string;
  /** Programs with a barrier; "hog" adds a thread with no barrier on CPU 1. */
  programs: number;
  hog: boolean;
  policies: Policy[];
  /** Which CPU each program's threads start on in round-robin order. */
  order: number[][];
}

export const PRESETS: Record<string, Preset> = {
  hog: {
    label: "Program A beside a CPU-bound thread",
    programs: 1,
    hog: true,
    policies: ["block", "spin", "space"],
    order: [[0], [1, 0]],
  },
  two: {
    label: "Programs A and B, two threads each",
    programs: 2,
    hog: false,
    policies: ["block", "spin", "gang", "space"],
    // CPU 0 happens to start with A's thread, CPU 1 with B's: the per-CPU
    // schedulers decide independently.
    order: [[0, 1], [1, 0]],
  },
};

export const POLICY_LABEL: Record<Policy, string> = {
  block: "Time-sliced, sleeping barrier",
  spin: "Time-sliced, spinning barrier",
  gang: "Gang scheduled",
  space: "Space shared",
};

export const presetKey = (x: unknown): string => (typeof x === "string" && x in PRESETS ? x : "hog");
export const policyOf = (key: string, x: unknown): Policy => {
  const ps = PRESETS[key].policies;
  return typeof x === "string" && (ps as string[]).includes(x) ? (x as Policy) : ps[0];
};

/**
 * Quantum slider range in ms. In Linux 6.18, EEVDF's default slice is
 * 0.7 ms × (1 + log2 n) for n CPUs, n capped at 8: 2.1 ms on the four-CPU
 * machine the measurements ran on, 2.8 ms on eight or more.
 */
export const Q_MIN = 0.5;
export const Q_MAX = 3;
export const Q_STEP = 0.1;
export const Q_DEFAULT = 2.1;
export const quantumOf = (x: unknown): number => {
  const v = typeof x === "number" ? x : typeof x === "string" ? Number(x) : NaN;
  if (!Number.isFinite(v)) return Q_DEFAULT;
  const snapped = Number((Math.round(v / Q_STEP) * Q_STEP).toFixed(1));
  return Math.min(Q_MAX, Math.max(Q_MIN, snapped));
};

/** One thread: program index (-1 for the hog), CPU, and its work per superstep. */
interface Thread {
  prog: number;
  cpu: number;
  work: number;
}

export interface Segment {
  cpu: number;
  start: number; // ticks
  end: number;
  prog: number; // -1 hog
  kind: Kind;
}

export interface Result {
  policy: Policy;
  q: number; // ms
  segments: Segment[];
  /** Finish time of each program, in ticks. */
  finish: number[];
  /** Barrier release times of each program, in ticks (the last is its finish). */
  releases: number[][];
  /** End of the simulated window: the last program's finish. */
  end: number;
  /** CPU ticks spent on programs' work, spinning, on the hog, and idle, up to end. */
  work: number;
  spin: number;
  hog: number;
  idle: number;
}

function threads(p: Preset, policy: Policy): Thread[] {
  const ts: Thread[] = [];
  if (policy === "space") {
    // Program i alone on CPU i, one thread doing both threads' work.
    for (let i = 0; i < p.programs; i++) ts.push({ prog: i, cpu: i, work: 2 * W });
    if (p.hog) ts.push({ prog: -1, cpu: 1, work: 0 });
    return ts;
  }
  for (let i = 0; i < p.programs; i++) for (let c = 0; c < CPUS; c++) ts.push({ prog: i, cpu: c, work: W });
  if (p.hog) ts.push({ prog: -1, cpu: 1, work: 0 });
  return ts;
}

/** Simulates one policy; q is the quantum (or gang slot) in ms. */
export function run(key: string, policy: Policy, qMs: number): Result {
  const p = PRESETS[key];
  const q = Math.round(quantumOf(qMs) / TICK_MS);
  const ts = threads(p, policy);
  const n = ts.length;
  const left = ts.map((t) => t.work); // work left in the current superstep
  const step = ts.map(() => 0); // supersteps completed
  const waiting = ts.map(() => false); // arrived at the barrier, not released
  const done = ts.map(() => false);
  const arrived = Array.from({ length: p.programs }, () => 0);
  const members = Array.from({ length: p.programs }, (_, i) => ts.map((t, j) => (t.prog === i ? j : -1)).filter((j) => j >= 0));
  const finish = Array.from({ length: p.programs }, () => -1);
  const releases: number[][] = Array.from({ length: p.programs }, () => []);
  const segments: Segment[] = [];
  let work = 0;
  let spin = 0;
  let hog = 0;
  let idle = 0;

  // Per-CPU round-robin queues, in the preset's starting order.
  const queue: number[][] = [];
  for (let c = 0; c < CPUS; c++) {
    const order = p.order[c] ?? [];
    const here = ts.map((t, j) => (t.cpu === c ? j : -1)).filter((j) => j >= 0);
    const progs = order.map((o) => (o === 1 && p.hog ? -1 : o));
    here.sort((a, b) => {
      const ia = progs.indexOf(ts[a].prog);
      const ib = progs.indexOf(ts[b].prog);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a - b;
    });
    queue.push(here);
  }
  const current: number[] = Array.from({ length: CPUS }, () => -1);
  const used: number[] = Array.from({ length: CPUS }, () => 0);
  const runnable = (j: number) => !done[j] && (policy === "spin" || !waiting[j]);

  const emit = (cpu: number, t: number, prog: number, kind: Kind) => {
    const last = segments.length ? findLast(segments, cpu) : undefined;
    if (last && last.end === t && last.prog === prog && last.kind === kind) last.end = t + 1;
    else segments.push({ cpu, start: t, end: t + 1, prog, kind });
  };

  const arrive = (j: number, t: number) => {
    const g = ts[j].prog;
    step[j] += 1;
    arrived[g] += 1;
    waiting[j] = true;
    if (arrived[g] === members[g].length) {
      arrived[g] = 0;
      releases[g].push(t);
      const last = step[j] >= STEPS;
      if (last) finish[g] = t;
      for (const k of members[g]) {
        waiting[k] = false;
        if (last) done[k] = true;
        else left[k] = ts[k].work;
        // A sleeping thread that is released rejoins the tail of its queue.
        if (!last && policy === "block" && k !== j && current[ts[k].cpu] !== k && !queue[ts[k].cpu].includes(k)) queue[ts[k].cpu].push(k);
      }
    }
  };

  const LIMIT = 100000;
  let t = 0;
  for (; t < LIMIT && finish.some((f) => f < 0); t++) {
    // Choose what each CPU runs during tick t.
    const pick: number[] = [];
    if (policy === "gang") {
      // Slot s goes to program s mod P among those not finished.
      const live = finish.map((f, i) => (f < 0 ? i : -1)).filter((i) => i >= 0);
      const g = live[Math.floor(t / q) % live.length];
      for (let c = 0; c < CPUS; c++) {
        const j = members[g].find((k) => ts[k].cpu === c);
        pick.push(j !== undefined && !done[j] ? j : -1);
      }
    } else {
      for (let c = 0; c < CPUS; c++) {
        let j = current[c];
        if (j >= 0 && (!runnable(j) || used[c] >= q)) {
          if (runnable(j)) queue[c].push(j);
          j = -1;
        }
        if (j < 0) {
          used[c] = 0;
          // Drop sleeping or finished threads from the head; they rejoin on release.
          while (queue[c].length && !runnable(queue[c][0])) queue[c].shift();
          j = queue[c].length ? (queue[c].shift() as number) : -1;
        }
        current[c] = j;
        pick.push(j);
      }
    }
    // Run tick t.
    const arrivals: number[] = [];
    for (let c = 0; c < CPUS; c++) {
      const j = pick[c];
      if (j < 0) {
        idle += 1;
        continue;
      }
      used[c] += 1;
      if (ts[j].prog < 0) {
        hog += 1;
        emit(c, t, -1, "run");
      } else if (waiting[j]) {
        if (policy === "gang") idle += 1;
        else {
          spin += 1;
          emit(c, t, ts[j].prog, "spin");
        }
      } else {
        work += 1;
        emit(c, t, ts[j].prog, "run");
        left[j] -= 1;
        if (left[j] === 0) arrivals.push(j);
      }
    }
    // Arrivals take effect at the end of the tick, in CPU order.
    for (const j of arrivals) arrive(j, t + 1);
  }
  return { policy, q: quantumOf(qMs), segments, finish, releases, end: t, work, spin, hog, idle };
}

function findLast(segments: Segment[], cpu: number): Segment | undefined {
  for (let i = segments.length - 1; i >= 0; i--) if (segments[i].cpu === cpu) return segments[i];
  return undefined;
}

/** Time a program needs alone on two CPUs, in ticks. */
export const aloneTicks = (): number => STEPS * W;

/** The x-axis span for a preset: the latest finish over every policy and quantum. */
export function span(key: string): number {
  let m = 0;
  const n = Math.round((Q_MAX - Q_MIN) / Q_STEP);
  for (const pol of PRESETS[key].policies) for (let i = 0; i <= n; i++) m = Math.max(m, run(key, pol, Q_MIN + i * Q_STEP).end);
  return m;
}

/**
 * Measured counterparts on Linux 6.18 (EEVDF), CPUs 2 and 3, 2,000
 * supersteps of 1 ms: median wall time over 5 runs. Source:
 * multiprocessor-scheduling-experiments/summary.txt (from raw/bsp-1ms.txt
 * via analyze.py). Two copies run one after the other (in turn) would take
 * twice the 2.30 s alone, 4.60 s. Ratios are computed from the rounded medians.
 */
export const MEASURED: Record<string, Partial<Record<Policy, string>>> = {
  hog: {
    block: "Measured on Linux 6.18, median of 5 runs: 4.56 s, 1.98× the 2.30 s alone.",
    spin: "Measured on Linux 6.18, median of 5 runs: 4.68 s, 2.03× the 2.30 s alone; the free CPU spun while it waited.",
    space: "Measured on Linux 6.18, median of 5 runs: 4.24 s, A as one thread on one CPU, a CPU-bound program on the other.",
  },
  two: {
    block: "Measured on Linux 6.18, median of 5 runs: 4.31 and 4.33 s with Linux placing threads, 4.96 s pinned; 4.60 s in turn.",
    spin: "Measured on Linux 6.18, median of 5 runs: 6.80 s each pinned, 7.23 and 7.11 s unpinned; 4.60 s in turn.",
    space: "Measured on Linux 6.18, median of 5 runs: 4.24 s for A and 4.45 s for B, each alone on its CPU.",
  },
};
