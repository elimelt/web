// An iteration-level simulator of one LLM serving instance, ported from
// content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/sim.py.
// The tests check that both produce the same schedule.
//
// An iteration's duration comes from the medians of Splitwise's published
// DGX-H100 profiling of Llama-2-70B at tensor parallelism 4 (cost_model.json
// beside the note), interpolated piecewise-linearly as SplitwiseSim does.

export const POLICIES = ["static", "fcfs", "sjf", "mixed", "chunked"] as const;
export type Policy = (typeof POLICIES)[number];

/** Prefill-only iteration time in ms, by prompt tokens in the batch. */
export const PREFILL_MS: [number, number][] = [
  [128, 49.08608901314437],
  [256, 50.976584025193006],
  [512, 59.71699999645352],
  [1024, 104.63126251124777],
  [2048, 200.4504704673309],
  [4096, 456.7018584930338],
  [8192, 924.9478529964108],
  [16384, 1726.0537210386246],
  [32768, 3520.4732670099474],
];

/** Decode-only iteration time in ms, by batch size. */
export const DECODE_MS: [number, number][] = [
  [1, 29.379983897228296],
  [2, 29.980288672730268],
  [4, 29.92060349696851],
  [8, 31.436320212779677],
  [16, 32.842764820203215],
  [32, 36.88472518138221],
  [64, 52.35591869045958],
];

export const MAX_BATCH_TOKENS = 8192;
export const MIXED_FACTOR = 1.1;

/** Piecewise-linear interpolation, extrapolating the end segments linearly. */
export function interp(table: [number, number][], x: number): number {
  let i = 0;
  while (i < table.length - 1 && table[i + 1][0] <= x) i++;
  i = Math.min(Math.max(i, 0), table.length - 2);
  const [x0, y0] = table[i];
  const [x1, y1] = table[i + 1];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** Seconds for one iteration carrying `prefill` prompt tokens and `decodes` decoding requests. */
export function iterationTime(prefill: number, decodes: number): number {
  if (prefill === 0) return interp(DECODE_MS, decodes) / 1000;
  if (decodes === 0) return interp(PREFILL_MS, prefill) / 1000;
  return Math.max(interp(DECODE_MS, decodes), MIXED_FACTOR * interp(PREFILL_MS, prefill + decodes)) / 1000;
}

export interface Request {
  arrival: number;
  prompt: number;
  output: number;
}

export type IterKind = "prefill" | "decode" | "mixed";

export interface Iteration {
  start: number;
  end: number;
  kind: IterKind;
  /** [request index, prompt tokens this iteration] */
  prefill: [number, number][];
  /** request indices that emitted a decode token */
  decode: number[];
}

export interface Result {
  first: number[];
  finish: number[];
  /** For static batching: when the request's batch released its slot. */
  release: number[];
  gaps: number[];
  iterations: Iteration[];
}

export interface Options {
  maxSeqs?: number;
  chunk?: number;
  /** Sort keys for sjf; defaults to the true output length. */
  keys?: number[];
}

interface R {
  i: number;
  arr: number;
  p: number;
  o: number;
  key: number;
  doneP: number;
  gen: number;
  first: number;
  finish: number;
  last: number;
}

export function simulate(reqs: Request[], policy: Policy, opts: Options = {}): Result {
  const maxSeqs = opts.maxSeqs ?? 64;
  const chunk = opts.chunk ?? 512;
  const rs: R[] = reqs.map((q, i) => ({
    i,
    arr: q.arrival,
    p: q.prompt,
    o: Math.max(q.output, 1),
    key: opts.keys ? opts.keys[i] : q.output,
    doneP: 0,
    gen: 0,
    first: NaN,
    finish: NaN,
    last: NaN,
  }));
  const n = rs.length;
  const release = rs.map(() => NaN);
  let t = 0;
  let nxt = 0;
  let waiting: R[] = [];
  let running: R[] = [];
  const gaps: number[] = [];
  const iterations: Iteration[] = [];

  const emit = (r: R, now: number) => {
    if (r.gen === 0) r.first = now;
    else gaps.push(now - r.last);
    r.last = now;
    r.gen += 1;
    if (r.gen >= r.o) r.finish = now;
  };
  const done = (r: R) => !Number.isNaN(r.finish);
  const push = (start: number, dt: number, kind: IterKind, prefill: [number, number][], decode: number[]) =>
    iterations.push({ start, end: start + dt, kind, prefill, decode });

  while (nxt < n || waiting.length || running.length) {
    while (nxt < n && rs[nxt].arr <= t) waiting.push(rs[nxt++]);
    if (!waiting.length && !running.length) {
      t = rs[nxt].arr;
      continue;
    }
    if (policy === "sjf") waiting.sort((a, b) => a.key - b.key || a.arr - b.arr || a.i - b.i);

    if (policy === "static") {
      if (!running.length) {
        const batch = waiting.slice(0, maxSeqs);
        waiting = waiting.slice(maxSeqs);
        const groups: R[][] = [];
        let group: R[] = [];
        let tok = 0;
        for (const r of batch) {
          if (group.length && tok + r.p > MAX_BATCH_TOKENS) {
            groups.push(group);
            group = [];
            tok = 0;
          }
          group.push(r);
          tok += r.p;
        }
        groups.push(group);
        for (const g of groups) {
          const dt = iterationTime(g.reduce((s, r) => s + r.p, 0), 0);
          push(t, dt, "prefill", g.map((r) => [r.i, r.p]), []);
          t += dt;
          for (const r of g) {
            r.doneP = r.p;
            emit(r, t);
          }
        }
        running = batch;
        continue;
      }
      const live = running.filter((r) => !done(r));
      if (!live.length) {
        for (const r of running) release[r.i] = t;
        running = [];
        continue;
      }
      const dt = iterationTime(0, running.length);
      push(t, dt, "decode", [], live.map((r) => r.i));
      t += dt;
      for (const r of live) emit(r, t);
      continue;
    }

    if (policy === "fcfs" || policy === "sjf" || policy === "mixed") {
      const admit: R[] = [];
      let tok = 0;
      for (const r of waiting) {
        if (running.length + admit.length >= maxSeqs || tok + r.p > MAX_BATCH_TOKENS) break;
        admit.push(r);
        tok += r.p;
      }
      if (admit.length) waiting = waiting.filter((r) => !admit.includes(r));
      const decodes = policy === "mixed" || !admit.length ? running : [];
      const dt = iterationTime(tok, decodes.length);
      const kind: IterKind = admit.length && decodes.length ? "mixed" : admit.length ? "prefill" : "decode";
      push(t, dt, kind, admit.map((r) => [r.i, r.p]), decodes.map((r) => r.i));
      t += dt;
      for (const r of decodes) emit(r, t);
      for (const r of admit) {
        r.doneP = r.p;
        emit(r, t);
      }
      running = [...running.filter((r) => !done(r)), ...admit.filter((r) => !done(r))];
      continue;
    }

    // chunked prefill (Sarathi-Serve)
    const decodes = running.filter((r) => r.doneP === r.p);
    let budget = chunk - decodes.length;
    const work: [R, number][] = [];
    for (const r of running) {
      if (r.doneP < r.p && budget > 0) {
        const c = Math.min(r.p - r.doneP, budget);
        work.push([r, c]);
        budget -= c;
      }
    }
    while (waiting.length && running.length < maxSeqs && budget > 0) {
      const r = waiting.shift()!;
      running.push(r);
      const c = Math.min(r.p, budget);
      work.push([r, c]);
      budget -= c;
    }
    const ptok = work.reduce((s, [, c]) => s + c, 0);
    const dt = iterationTime(ptok, decodes.length);
    const kind: IterKind = work.length && decodes.length ? "mixed" : work.length ? "prefill" : "decode";
    push(t, dt, kind, work.map(([r, c]) => [r.i, c]), decodes.map((r) => r.i));
    t += dt;
    for (const r of decodes) emit(r, t);
    for (const [r, c] of work) {
      r.doneP += c;
      if (r.doneP === r.p) emit(r, t);
    }
    running = running.filter((r) => !done(r));
  }

  return { first: rs.map((r) => r.first), finish: rs.map((r) => r.finish), release, gaps, iterations };
}

export function percentile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const k = (s.length - 1) * q;
  const lo = Math.floor(k);
  const hi = Math.min(lo + 1, s.length - 1);
  return s[lo] + (s[hi] - s[lo]) * (k - lo);
}

/** Ten consecutive requests from the Azure conversation trace (first 10-minute window,
 * requests 37 to 46), arrival times relative to the first. */
export const SLICE: Request[] = [
  { arrival: 0.0, prompt: 126, output: 172 },
  { arrival: 0.281984, prompt: 209, output: 181 },
  { arrival: 0.658531, prompt: 209, output: 181 },
  { arrival: 1.433424, prompt: 28, output: 175 },
  { arrival: 2.055513, prompt: 437, output: 88 },
  { arrival: 2.182089, prompt: 181, output: 104 },
  { arrival: 2.36855, prompt: 203, output: 138 },
  { arrival: 2.510507, prompt: 200, output: 177 },
  { arrival: 2.536968, prompt: 4073, output: 58 },
  { arrival: 2.611382, prompt: 91, output: 16 },
];
