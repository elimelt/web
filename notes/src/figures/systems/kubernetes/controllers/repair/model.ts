// A controller, its cache and its queue, against a small API server.
// Time is in milliseconds and simulated. A write reaches the server at once.
// Its notice reaches each controller's cache `lag` ms later, in order and
// 1 ms apart, and the controller runs after each notice.

export interface Cache {
  /** The version of the newest write this copy shows. */
  readonly version: number;
  get(key: string): { replicas: number };
  pods(key: string): string[];
}

export interface Api {
  /** The version of this controller's own last write, 0 before the first. */
  readonly version: number;
  create(key: string, name?: string): string | null;
  delete(pod: string): void;
}

export type Event =
  | { type: "replicas"; from: number; to: number }
  | { type: "pod added"; pod: string }
  | { type: "pod deleted"; pod: string };

export interface Program {
  reconcile?: (key: string, cache: Cache, api: Api) => void;
  onEvent?: (event: Event, api: Api) => void;
}

/** Starts the program afresh, as a new process does: nothing is remembered. */
export type Make = () => Program;

type Step = { at: number; note?: string } & ({ do: "scale"; to: number } | { do: "kill" } | { do: "repeat" } | { do: "down" } | { do: "up" });

export interface Test {
  id: string;
  title: string;
  /** Pods asked for before the clock starts, and at 0 ms. */
  before: number;
  asked: number;
  script: Step[];
  /** The process dies after this many creates. */
  crashAfter?: number;
  copies?: number;
}

export const TESTS: Test[] = [
  { id: "fresh", title: "Five pods from nothing", before: 0, asked: 5, script: [] },
  { id: "repeat", title: "A notice comes twice", before: 0, asked: 5, script: [{ at: 20, do: "repeat", note: "again" }] },
  { id: "asleep", title: "2 becomes 5 while it’s down", before: 2, asked: 2, script: [{ at: 20, do: "down" }, { at: 50, do: "scale", to: 5 }, { at: 80, do: "up" }] },
  { id: "burst", title: "2 becomes 5, at once 3", before: 2, asked: 2, script: [{ at: 20, do: "scale", to: 5 }, { at: 21, do: "scale", to: 3 }] },
  { id: "dies", title: "A pod dies", before: 5, asked: 5, script: [{ at: 20, do: "kill", note: "dies" }] },
  { id: "crash", title: "It crashes after two pods", before: 0, asked: 5, crashAfter: 2, script: [{ at: 60, do: "up" }] },
];

export const TWO: Test = { id: "two", title: "Two copies of it run", before: 0, asked: 5, copies: 2, script: [] };

export interface Run {
  t: number;
  copy: number;
  /** What it was shown: pods in the cache and pods asked for, or an event. */
  counted: number | null;
  wanted: number;
  event: string;
  created: number;
  taken: number;
  deleted: number;
  error: string;
  /** Pods that exist once it is done. */
  pods: number;
}

export interface Result {
  id: string;
  /** [ms, pods] and [ms, pods asked for], one entry per change. */
  pods: [number, number][];
  asked: [number, number][];
  down: [number, number][];
  peak: number;
  most: number;
  started: number;
  final: number;
  want: number;
  ok: boolean;
  runs: Run[];
  error: string;
}

export interface Options {
  lag?: number;
  /** Milliseconds each write takes. The page uses 0. */
  cost?: number;
  /** The server turns down creates past this many pods, so runaway code ends. */
  room?: number;
}

const SETTLE = 1000;
const END = 1000;
const KEY = "web";
const MAX_RUNS = 5000;

class Crash extends Error {}

type Notice = { at: number; version: number } & Event;

class Process {
  program: Program | null = null;
  replicas = 0;
  pods: string[] = [];
  version = 0;
  wrote = 0;
  queued = false;
  timers: number[] = [];
  failures = 0;
  busyUntil = -Infinity;
  wire: Notice[] = [];
  last = -Infinity;
}

const message = (e: unknown): string => (e instanceof Error ? (e.name === "Error" ? e.message : `${e.name}: ${e.message}`) : String(e));
const say = (e: Event): string => (e.type === "replicas" ? `replicas: ${e.from} to ${e.to}` : e.type);

export function simulate(make: Make, test: Test, { lag = 50, cost = 0, room = 60 }: Options = {}): Result {
  const gap = lag > 0 ? 1 : 0;
  const pods: string[] = [];
  const procs = Array.from({ length: test.copies ?? 1 }, () => new Process());
  const runs: Run[] = [];
  const trace: [number, number][] = [];
  const asked: [number, number][] = [];
  const down: [number, number][] = [];
  let t = -SETTLE;
  let version = 1;
  let want = test.before;
  let most = test.asked;
  let peak = 0;
  let started = 0;
  let created = 0;
  let serial = 0;
  let count = 0;
  let firstError = "";

  // A short run of letters that looks random and is the same every time.
  const fresh = (): string => {
    serial++;
    let x = (serial * 7919 + 104729) % 14776336;
    let s = "";
    for (let i = 0; i < 4; i++) {
      s += "bcdfghjklmnpqrstvwxz2456789"[x % 27];
      x = Math.floor(x / 27);
    }
    return `${KEY}-${s}`;
  };
  const mark = (line: [number, number][], value: number): void => {
    if (t < 0) return;
    const end = line.at(-1);
    if (end && end[0] === t) end[1] = value;
    else if (!end || end[1] !== value) line.push([t, value]);
  };
  const sawPods = (): void => {
    mark(trace, pods.length);
    if (t >= 0) peak = Math.max(peak, pods.length);
  };
  const tell = (e: Event, after = 0): void => {
    version++;
    for (const p of procs) {
      if (!p.program) continue;
      const at = Math.max(t + after + lag, p.last + gap);
      p.last = at;
      p.wire.push({ at, version, ...e });
    }
  };
  const dispatch = (p: Process, e: Event): void => {
    p.queued = true;
    if (p.program?.onEvent) step(p, (api) => p.program!.onEvent!(e, api), { counted: null, event: say(e) });
  };

  // A new process lists what exists, straight from the server, and hears of
  // each thing in it as if it were new. That is all an informer can say.
  const start = (p: Process): void => {
    Object.assign(p, new Process());
    p.version = version;
    p.replicas = want;
    p.pods = [...pods];
    try {
      p.program = make();
    } catch (e) {
      firstError ||= message(e);
      p.program = {};
    }
    dispatch(p, { type: "replicas", from: 0, to: want });
    for (const pod of p.pods) if (p.program) dispatch(p, { type: "pod added", pod });
  };

  function step(p: Process, call: (api: Api) => unknown, saw: { counted: number | null; event: string }): void {
    if (++count > MAX_RUNS) return;
    const run: Run = { t, copy: procs.indexOf(p), ...saw, wanted: p.replicas, created: 0, taken: 0, deleted: 0, error: "", pods: 0 };
    let writes = 0;
    let dead = false;
    const api: Api = {
      get version() {
        return p.wrote;
      },
      create(_key, name) {
        if (dead) throw new Crash();
        writes++;
        const pod = name === undefined ? fresh() : String(name);
        if (pods.includes(pod)) {
          run.taken++;
          return null;
        }
        if (pods.length >= room) throw new Error(`no room for more than ${room} pods`);
        pods.push(pod);
        run.created++;
        if (t >= 0) started++;
        tell({ type: "pod added", pod }, writes * cost);
        p.wrote = version;
        if (t >= 0 && ++created === test.crashAfter) {
          dead = true;
          throw new Crash();
        }
        return pod;
      },
      delete(pod) {
        if (dead) throw new Crash();
        writes++;
        const i = pods.indexOf(pod);
        if (i < 0) return;
        pods.splice(i, 1);
        run.deleted++;
        tell({ type: "pod deleted", pod }, writes * cost);
        p.wrote = version;
      },
    };
    try {
      const back = call(api);
      if (back instanceof Promise) {
        back.catch(() => {});
        throw new Error("it has to finish before it returns, so no async here");
      }
      p.failures = 0;
    } catch (e) {
      if (!dead) {
        run.error = message(e);
        firstError ||= run.error;
        // client-go's default: 5 ms, doubled with each failure in a row.
        p.timers.push(t + Math.min(5 * 2 ** p.failures++, 1_000_000));
      }
    }
    if (dead) {
      run.error = "crash";
      p.program = null;
      down.push([t, Infinity]);
    }
    p.busyUntil = t + writes * cost;
    run.pods = pods.length;
    sawPods();
    if (t >= 0) runs.push(run);
  }

  const work = (p: Process): void => {
    if (!p.queued || !p.program || t < p.busyUntil) return;
    p.queued = false;
    const { reconcile } = p.program;
    if (!reconcile) return;
    const seen = [...p.pods];
    const cache: Cache = { version: p.version, get: () => ({ replicas: p.replicas }), pods: () => [...seen] };
    step(p, (api) => reconcile(KEY, cache, api), { counted: seen.length, event: "" });
  };

  const play = (s: Step): void => {
    if (s.do === "scale") {
      tell({ type: "replicas", from: want, to: s.to });
      want = s.to;
      most = Math.max(most, want);
      mark(asked, want);
    } else if (s.do === "kill" && pods.length) {
      tell({ type: "pod deleted", pod: pods.shift()! });
      sawPods();
    } else if (s.do === "repeat") {
      for (const p of procs) if (p.program) dispatch(p, { type: "replicas", from: p.replicas, to: p.replicas });
    } else if (s.do === "down") {
      down.push([t, Infinity]);
      for (const p of procs) p.program = null;
    } else if (s.do === "up") {
      const gone = down.at(-1);
      if (gone) gone[1] = t;
      for (const p of procs) if (!p.program) start(p);
    }
  };

  if (test.before) for (const p of procs) start(p);
  for (; t <= END; t++) {
    if (t === 0) {
      want = test.asked;
      asked.push([0, want]);
      if (!test.before) for (const p of procs) start(p);
      sawPods();
    }
    for (const s of test.script) if (s.at === t) play(s);
    for (const p of procs) {
      while (p.program && p.wire.length && p.wire[0].at <= t) {
        const { at: _, version: v, ...e } = p.wire.shift()!;
        p.version = v;
        if (e.type === "replicas") p.replicas = e.to;
        else if (e.type === "pod added") p.pods.push(e.pod);
        else p.pods = p.pods.filter((x) => x !== e.pod);
        dispatch(p, e);
      }
      if (p.timers.some((at) => at <= t)) {
        p.timers = p.timers.filter((at) => at > t);
        p.queued = true;
      }
    }
    for (const p of procs) work(p);
  }

  const final = pods.length;
  return { id: test.id, pods: trace, asked, down, peak, most, started, final, want, ok: final === want && peak <= most, runs, error: firstError };
}

/** Turns the text in the editor into a program that can be started again and again. */
export function compile(source: string): Make {
  const start = new Function(`"use strict";\n${source}\nreturn {
    reconcile: typeof reconcile === "function" ? reconcile : undefined,
    onEvent: typeof onEvent === "function" ? onEvent : undefined,
  };`) as Make;
  const made = start();
  if (!made.reconcile && !made.onEvent) throw new Error("there is no function called reconcile");
  return start;
}

export const runAll = (source: string, lag: number, tests: Test[] = TESTS): Result[] => {
  const make = compile(source);
  return tests.map((test) => simulate(make, test, { lag }));
};
