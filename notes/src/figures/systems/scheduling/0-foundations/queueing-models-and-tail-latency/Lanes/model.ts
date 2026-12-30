// A service with several workers, simulated request by request. Times are ms.
// The rule decides which worker a request goes to and in what order it is served.

export const SHORT = 0.8;
export const LONG = 40;
export const P_LONG = 0.005;
export const MEAN = (1 - P_LONG) * SHORT + P_LONG * LONG;
export const BUSY = 12.8;
export const WORKERS = 16;
export const SLICE = 1;

export type Rule = "own" | "two" | "one" | "turns";

export interface Requests {
  arrive: Float64Array;
  size: Float64Array;
  /** The queue a random choice picks, and the second one that "two" looks at. */
  first: Int32Array;
  other: Int32Array;
}

/** One stretch of a worker's time spent on one request. */
export interface Run { worker: number; from: number; to: number; request: number }

export interface Result { done: Float64Array; runs: Run[] }

/** Repeatable random numbers in [0, 1) (mulberry32). */
export function random(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function requests(n: number, seed: number, workers = WORKERS, kind: "rare" | "smooth" = "rare", busy = BUSY): Requests {
  const u = random(seed);
  const r = { arrive: new Float64Array(n), size: new Float64Array(n), first: new Int32Array(n), other: new Int32Array(n) };
  let now = 0;
  for (let i = 0; i < n; i++) {
    now -= (Math.log(1 - u()) * MEAN) / busy;
    r.arrive[i] = now;
    r.size[i] = kind === "smooth" ? -Math.log(1 - u()) * MEAN : u() < P_LONG ? LONG : SHORT;
    r.first[i] = Math.floor(u() * workers);
    r.other[i] = workers > 1 ? (r.first[i] + 1 + Math.floor(u() * (workers - 1))) % workers : 0;
  }
  return r;
}

export function serve(rule: Rule, r: Requests, workers = WORKERS, record = true): Result {
  return rule === "turns" ? inTurns(r, workers, record) : toTheEnd(rule, r, workers, record);
}

/** Rules under which a request, once started, keeps its worker until it is done. */
function toTheEnd(rule: Rule, r: Requests, workers: number, record: boolean): Result {
  const n = r.arrive.length;
  const done = new Float64Array(n);
  const runs: Run[] = [];
  const freeAt = new Float64Array(workers);
  // Finishing times of the requests each worker still holds, oldest at head[w].
  const held: number[][] = Array.from({ length: workers }, () => []);
  const head = new Int32Array(workers);
  const waiting = (w: number, now: number): number => {
    while (head[w] < held[w].length && held[w][head[w]] <= now) head[w]++;
    return held[w].length - head[w];
  };
  for (let i = 0; i < n; i++) {
    const now = r.arrive[i];
    let w = r.first[i];
    if (rule === "one") {
      // First in line takes the worker that is free first. Among idle ones, any will do.
      for (let k = 1; k < workers; k++) {
        const v = (r.first[i] + k) % workers;
        if (Math.max(freeAt[v], now) < Math.max(freeAt[w], now)) w = v;
      }
    } else if (rule === "two" && waiting(r.other[i], now) < waiting(w, now)) w = r.other[i];
    const from = Math.max(now, freeAt[w]);
    freeAt[w] = done[i] = from + r.size[i];
    if (rule === "two") held[w].push(done[i]);
    if (record) runs.push({ worker: w, from, to: done[i], request: i });
  }
  return { done, runs };
}

/** Own queues, but a request leaves the worker after SLICE ms and queues again. */
function inTurns(r: Requests, workers: number, record: boolean): Result {
  const n = r.arrive.length;
  const done = new Float64Array(n);
  const runs: Run[] = [];
  const mine: number[][] = Array.from({ length: workers }, () => []);
  for (let i = 0; i < n; i++) mine[r.first[i]].push(i);
  const left = Float64Array.from(r.size);
  for (let w = 0; w < workers; w++) {
    let line: number[] = [];
    let head = 0;
    let next = 0;
    let now = 0;
    while (next < mine[w].length || head < line.length) {
      if (head === line.length) {
        now = Math.max(now, r.arrive[mine[w][next]]);
        line.push(mine[w][next++]);
      }
      const i = line[head++];
      const from = now;
      now += Math.min(SLICE, left[i]);
      left[i] -= now - from;
      while (next < mine[w].length && r.arrive[mine[w][next]] <= now) line.push(mine[w][next++]);
      if (left[i] > 1e-9) line.push(i);
      else done[i] = now;
      if (record) {
        const last = runs.at(-1);
        if (last && last.worker === w && last.request === i && last.to === from) last.to = now;
        else runs.push({ worker: w, from, to: now, request: i });
      }
      if (head > 4096) {
        line = line.slice(head);
        head = 0;
      }
    }
  }
  return { done, runs };
}

/** Response times, or the time spent not being worked on. */
export const response = (r: Requests, x: Result): Float64Array => x.done.map((d, i) => d - r.arrive[i]);
export const waits = (r: Requests, x: Result): Float64Array => x.done.map((d, i) => Math.max(0, d - r.arrive[i] - r.size[i]));

export function quantile(values: Float64Array, q: number): number {
  const v = Float64Array.from(values).sort();
  const at = q * (v.length - 1);
  const lo = Math.floor(at);
  return v[lo] + (at - lo) * (v[Math.min(lo + 1, v.length - 1)] - v[lo]);
}

// The stretch the figure shows: 60 ms, after the queues have had time to settle.
export const SETTLE = 1000;
export const SPAN = 60;
export const SEED = 59;
/** A short request counts as held up after this long. */
export const HELD_UP = 5;

export interface Scene { r: Requests; results: Record<Rule, Result>; shown: number[] }

export function scene(seed = SEED): Scene {
  const r = requests(Math.ceil(((SETTLE + SPAN + 400) * BUSY) / MEAN), seed);
  const results = Object.fromEntries((["own", "two", "one", "turns"] as Rule[]).map((k) => [k, serve(k, r)])) as Record<Rule, Result>;
  const shown = [...r.arrive.keys()].filter((i) => r.arrive[i] >= SETTLE && r.arrive[i] < SETTLE + SPAN);
  return { r, results, shown };
}

/** Short requests that arrive in the stretch, and those held up. */
export function heldUp(s: Scene, rule: Rule): { of: number; held: number; worst: number } {
  const w = waits(s.r, s.results[rule]);
  const short = s.shown.filter((i) => s.r.size[i] === SHORT);
  return { of: short.length, held: short.filter((i) => w[i] > HELD_UP).length, worst: Math.max(...short.map((i) => w[i])) };
}
