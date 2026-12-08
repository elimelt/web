// Replays real scheduler traces of small threaded programs, free of the DOM.
// The events were recorded with the kernel's sched tracepoints (ftrace) on a
// 4-vCPU VM; content/.../4-concurrency-and-threads-experiments/ holds the
// programs (traced.c), the recording script (trace.sh) and the converter
// (parse_trace.py), which also computes the reference intervals the tests
// compare against.

import data from "../../../../../../content/systems/operating-systems/concurrency/4-concurrency-and-threads-experiments/figure.json";

export type Kind = "mark" | "fork" | "new" | "wake" | "switch" | "exit" | "migrate";

export interface TraceEvent {
  t: number; // microseconds since the program's "start" marker
  c: number; // CPU the event was recorded on
  k: Kind;
  th?: string;
  text?: string;
  child?: string;
  by?: string;
  to?: number;
  from?: number;
  irq?: boolean;
  prev?: string;
  state?: string;
  next?: string;
}

export interface Run {
  threads: string[];
  end: number;
  events: TraceEvent[];
}

export type State = "INIT" | "READY" | "RUNNING" | "WAITING" | "FINISHED";

export interface Interval {
  th: string;
  state: State;
  cpu: number | null;
  from: number;
  to: number;
}

export const RUNS = data as unknown as Record<string, Run>;

export interface Scenario {
  key: string;
  label: string;
  /** Marker texts that bound the window the figure shows ("" = whole run). */
  from: string;
  until: string;
  /** Unit of the time axis and of the times in the text. */
  scale: "ms" | "us";
  /** The CPUs the recorded program was allowed to run on. */
  cpus: number[];
  /** Whether the program writes a trace marker before each step inside the window. */
  marks: boolean;
}

// Ping-pong marks only the start and end of its loop; a marker per read and
// write would add a system call to every step it is meant to show.
const PP = { from: "main: start 3 round trips", until: "main: done, pthread_join B", scale: "us", marks: false } as const;

/** One figure, three recordings: the life-cycle program and the pipe ping-pong on one and on two CPUs. */
export const PRESETS: Record<string, { label: string; scenarios: Scenario[] }> = {
  trace: {
    label: "Scheduler traces of threads on CPUs 2 and 3",
    scenarios: [
      { key: "lifecycle", label: "Life cycle", from: "", until: "", scale: "ms", cpus: [2, 3], marks: true },
      { key: "pingpong1cpu", label: "Ping-pong, one CPU", ...PP, cpus: [2] },
      { key: "pingpong2cpu", label: "Ping-pong, two CPUs", ...PP, cpus: [2, 3] },
    ],
  },
};

export const presetKey = (p: unknown): string => (typeof p === "string" && p in PRESETS ? p : "trace");

/** The CPUs the traced programs were confined to. */
export const CPUS = [2, 3];

const isOurs = (run: Run, name: string | undefined): name is string => !!name && run.threads.includes(name);

/** The state a thread enters when it is switched out with this prev_state. */
export function stateAfterSwitchOut(prevState: string): State {
  if (prevState.startsWith("R")) return "READY";
  if (prevState === "X" || prevState === "Z") return "FINISHED";
  return "WAITING";
}

/** State intervals of every thread over the whole run. */
export function intervals(run: Run): Interval[] {
  const firstCpu = run.events[0].c;
  const cur = new Map<string, { state: State; cpu: number | null; since: number }>([["main", { state: "RUNNING", cpu: firstCpu, since: 0 }]]);
  const out: Interval[] = [];
  const go = (th: string, state: State, cpu: number | null, t: number) => {
    const c = cur.get(th);
    if (c && c.state === state && c.cpu === cpu) return;
    if (c) out.push({ th, state: c.state, cpu: c.cpu, from: c.since, to: t });
    cur.set(th, { state, cpu, since: t });
  };
  for (const e of run.events) {
    if (e.k === "fork" && e.child) go(e.child, "INIT", null, e.t);
    else if ((e.k === "new" || e.k === "wake") && isOurs(run, e.th)) go(e.th, "READY", null, e.t);
    else if (e.k === "switch") {
      if (isOurs(run, e.prev)) go(e.prev, stateAfterSwitchOut(e.state ?? ""), null, e.t);
      if (isOurs(run, e.next)) go(e.next, "RUNNING", e.c, e.t);
    }
  }
  for (const [th, c] of cur) out.push({ th, state: c.state, cpu: c.cpu, from: c.since, to: Math.max(run.end, c.since) });
  out.sort((a, b) => (a.th < b.th ? -1 : a.th > b.th ? 1 : a.from - b.from));
  return out;
}

/** The [start, end] of the shown window, in microseconds. */
export function window(run: Run, s: Scenario): [number, number] {
  const at = (text: string, dflt: number) => (text ? run.events.find((e) => e.k === "mark" && e.text === text)?.t ?? dflt : dflt);
  return [at(s.from, 0), at(s.until, run.end)];
}

/** True for a scheduler event that changes the state of one of the traced threads. */
export function involves(run: Run, e: TraceEvent): boolean {
  if (e.k === "mark") return false;
  if (e.k === "switch") return isOurs(run, e.prev) || isOurs(run, e.next);
  return isOurs(run, e.k === "fork" ? e.child : e.th);
}

/** Indices of the events that are steps: every such event in the window. */
export function steps(run: Run, s: Scenario): number[] {
  const [a, b] = window(run, s);
  const idx: number[] = [];
  run.events.forEach((e, i) => {
    if (involves(run, e) && e.t >= a && e.t <= b) idx.push(i);
  });
  return idx;
}

export interface Snapshot {
  t: number;
  state: Record<string, State | null>;
  /** For READY threads, the CPU whose run queue holds them. */
  queue: Record<string, number | null>;
  /** What each CPU runs: one of our threads, "idle", another task's name, or null (not yet seen). */
  cpu: Record<number, string | null>;
  /** The last program step (trace marker) each thread wrote. */
  doing: Record<string, string>;
  /** When each READY thread became ready. */
  readySince: Record<string, number>;
}

/** The system as the trace shows it after events[0..upto] (upto = -1: before any event). */
export function snapshot(run: Run, upto: number): Snapshot {
  const firstCpu = run.events[0].c;
  const s: Snapshot = { t: 0, state: {}, queue: {}, cpu: {}, doing: {}, readySince: {} };
  for (const th of run.threads) {
    s.state[th] = th === "main" ? "RUNNING" : null;
    s.queue[th] = null;
  }
  for (const c of CPUS) s.cpu[c] = c === firstCpu ? "main" : null;
  for (let i = 0; i <= upto && i < run.events.length; i++) {
    const e = run.events[i];
    s.t = e.t;
    if (e.k === "mark" && e.th) {
      const text = e.text ?? "";
      s.doing[e.th] = text.includes(": ") ? text.slice(text.indexOf(": ") + 2) : text;
    } else if (e.k === "fork" && e.child) {
      s.state[e.child] = "INIT";
    } else if ((e.k === "new" || e.k === "wake") && isOurs(run, e.th)) {
      s.state[e.th] = "READY";
      s.queue[e.th] = e.to ?? null;
      s.readySince[e.th] = e.t;
    } else if (e.k === "migrate" && isOurs(run, e.th) && s.state[e.th] === "READY") {
      s.queue[e.th] = e.to ?? null;
    } else if (e.k === "switch") {
      if (isOurs(run, e.prev)) {
        const st = stateAfterSwitchOut(e.state ?? "");
        s.state[e.prev] = st;
        s.queue[e.prev] = st === "READY" ? e.c : null;
        if (st === "READY") s.readySince[e.prev] = e.t;
      }
      if (isOurs(run, e.next)) {
        s.state[e.next] = "RUNNING";
        s.queue[e.next] = null;
      }
      s.cpu[e.c] = e.next ?? null;
    }
  }
  return s;
}

const who = (run: Run, name: string | undefined): string =>
  !name ? "?" : name === "idle" ? "the idle task" : isOurs(run, name) ? name : `another task (${name})`;

const STATE_WORD: Record<string, string> = {
  S: "asleep, S",
  D: "uninterruptible sleep, D",
  X: "dead, X",
  Z: "zombie, Z",
};

/** Non-breaking space: keeps a number on the same line as its unit or noun. */
export const NB = "\u00a0";

/** Joins each number to the unit or "CPU" beside it with a non-breaking space. */
export const keepUnits = (text: string): string =>
  text.replace(/(\d) (ms|µs)/g, `$1${NB}$2`).replace(/\b(CPUs?) (\d)/g, `$1${NB}$2`);

/** "CPU 2", never broken across lines. */
export const cpuName = (c: number | undefined): string => `CPU${NB}${c}`;

/** Formats a time in microseconds for the run's scale. */
export function fmt(us: number, scale: "ms" | "us"): string {
  return scale === "ms" ? `${(us / 1000).toFixed(3)}${NB}ms` : `${us}${NB}µs`;
}


/** One or two sentences describing event i and the transitions it causes. */
export function describe(run: Run, i: number, scale: "ms" | "us"): string {
  const e = run.events[i];
  const before = snapshot(run, i - 1);
  switch (e.k) {
    case "fork":
      return `${e.th} calls clone(); the kernel allocates ${e.child}'s task_struct and kernel stack. ${e.child}: created, INIT.`;
    case "new":
      return `${e.by} finishes creating ${e.th} and puts it on ${cpuName(e.to)}'s run queue. ${e.th}: INIT → READY.`;
    case "wake": {
      const change = `${e.th}: ${before.state[e.th ?? ""] ?? "WAITING"} → READY.`;
      if (e.irq) return `An interrupt handler on ${cpuName(e.c)} wakes ${e.th} onto ${cpuName(e.to)}'s run queue. ${change}`;
      return `${who(run, e.by)} wakes ${e.th} onto ${cpuName(e.to)}'s run queue. ${change}`;
    }
    case "migrate":
      return before.state[e.th ?? ""] === "READY"
        ? `The scheduler moves ${e.th} from ${cpuName(e.from)}'s run queue to ${cpuName(e.to)}'s.`
        : `The scheduler reassigns ${e.th} from ${cpuName(e.from)} to ${cpuName(e.to)}, where its wakeup will queue it.`;
    case "exit":
      return `${e.th} has returned from its start routine; the kernel runs do_exit() and releases its resources. It still holds the CPU until its next switch.`;
    case "switch": {
      const prev = e.prev ?? "?";
      const next = e.next ?? "?";
      const parts = [`${cpuName(e.c)} switches from ${who(run, prev)} to ${who(run, next)}.`];
      if (isOurs(run, prev)) {
        const st = stateAfterSwitchOut(e.state ?? "");
        const why = st === "READY" ? "preempted while runnable, R" : STATE_WORD[e.state ?? ""] ?? e.state;
        parts.push(`${prev}: RUNNING → ${st} (${why}).`);
      }
      if (isOurs(run, next)) {
        const since = before.readySince[next];
        // The trace's timestamps have 1 µs resolution, so a wait of 0 is under 1 µs.
        const d = since !== undefined && before.state[next] === "READY" ? e.t - since : null;
        const waited = d === null ? "" : d === 0 ? ` less than 1${NB}µs after its wakeup` : ` after ${fmt(d, scale)} ready`;
        parts.push(`${next}: READY → RUNNING${waited}.`);
      }
      return parts.join(" ");
    }
    default:
      return "";
  }
}
