// Ten consecutive requests of the Azure conversation trace on one simulated
// Llama-2-70B server, whose pass times are interpolated from Splitwise's
// measured medians (cost_model.json beside the note), exactly as sim.py does.
//
// Every prompt is read whole, in the same pass as the answers being written
// (sim.py's "mixed" policy), except the ninth: it is split at cuts the reader
// chooses, one piece per pass. A piece also pays for looking back at the part
// of its prompt that was read before it. With no cuts this is sim.py's schedule.
// Tested against chunk_cuts.py, written separately.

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

export const DECODE_MS: [number, number][] = [
  [1, 29.379983897228296],
  [2, 29.980288672730268],
  [4, 29.92060349696851],
  [8, 31.436320212779677],
  [16, 32.842764820203215],
  [32, 36.88472518138221],
  [64, 52.35591869045958],
];

export const MAX_SEQS = 64;
export const MAX_BATCH_TOKENS = 8192;
export const MIXED_FACTOR = 1.1;

/** Piecewise-linear interpolation with linear extrapolation, as sim.py's Interp. */
export function interp(table: [number, number][], x: number): number {
  let i = 0;
  while (i < table.length - 1 && table[i + 1][0] <= x) i++;
  i = Math.min(Math.max(i, 0), table.length - 2);
  const [x0, y0] = table[i];
  const [x1, y1] = table[i + 1];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** Milliseconds per pair of a token read now and one of the same prompt read before: sim.py's look_back. */
export const LOOK_BACK_MS = (interp(PREFILL_MS, 4096) - 4 * interp(PREFILL_MS, 1024)) / (6 * 1024 * 1024);

/** Seconds for one iteration with `prefill` prompt tokens and `decodes` decoding requests (sim.py's CostModel). */
export function iterationTime(prefill: number, decodes: number, pairs = 0): number {
  if (prefill === 0) return interp(DECODE_MS, decodes) / 1000;
  const back = LOOK_BACK_MS * pairs;
  if (decodes === 0) return (interp(PREFILL_MS, prefill) + back) / 1000;
  return Math.max(interp(DECODE_MS, decodes), MIXED_FACTOR * (interp(PREFILL_MS, prefill + decodes) + back)) / 1000;
}

export interface Request {
  arrival: number;
  prompt: number;
  output: number;
}

/** Requests 37 to 46 of the Azure 2023 conversation trace, arrival times relative to the first. */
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

/** The request whose prompt the reader cuts. */
export const LONG = 8;

export interface Iteration {
  start: number;
  end: number;
  /** Prompt tokens of the long request in this iteration. */
  chunk: number;
  /** Prompt tokens of other requests, prefilled whole. */
  other: number;
  /** Requests that emitted a decode token. */
  decodes: number;
  /** Every request in the pass, with the prompt tokens it read, or 0 if it wrote a token. */
  who: [number, number][];
}

export interface Gap {
  /** Request index. */
  req: number;
  /** Time of the token that ends the gap. */
  t: number;
  /** Seconds since the request's previous token. */
  gap: number;
}

export interface Result {
  iterations: Iteration[];
  first: number[];
  finish: number[];
  gaps: Gap[];
}

/** Chunk sizes from cut positions: cuts are token offsets strictly inside (0, prompt). */
export function chunks(cuts: number[], prompt = SLICE[LONG].prompt): number[] {
  const inner = [...new Set(cuts.filter((c) => c > 0 && c < prompt))].sort((a, b) => a - b);
  const edges = [0, ...inner, prompt];
  return edges.slice(1).map((e, i) => e - edges[i]);
}

interface Live {
  i: number;
  arr: number;
  p: number;
  o: number;
  gen: number;
  first: number;
  finish: number;
  last: number;
  /** Chunks still to prefill (the long request only). */
  todo: number[];
}

export function simulate(cuts: number[], reqs: Request[] = SLICE, long = LONG): Result {
  const rs: Live[] = reqs.map((q, i) => ({
    i,
    arr: q.arrival,
    p: q.prompt,
    o: Math.max(q.output, 1),
    gen: 0,
    first: NaN,
    finish: NaN,
    last: NaN,
    todo: i === long ? chunks(cuts, q.prompt) : [q.prompt],
  }));
  const n = rs.length;
  let t = 0;
  let next = 0;
  let waiting: Live[] = [];
  let running: Live[] = [];
  /** Admitted but still prefilling (only a chunked long request). */
  let filling: Live[] = [];
  const gaps: Gap[] = [];
  const iterations: Iteration[] = [];

  const emit = (r: Live, now: number) => {
    if (r.gen === 0) r.first = now;
    else gaps.push({ req: r.i, t: now, gap: now - r.last });
    r.last = now;
    r.gen += 1;
    if (r.gen >= r.o) r.finish = now;
  };

  while (next < n || waiting.length || running.length || filling.length) {
    while (next < n && rs[next].arr <= t) waiting.push(rs[next++]);
    if (!waiting.length && !running.length && !filling.length) {
      t = rs[next].arr;
      continue;
    }
    // Continuing chunks first, then whole admissions in arrival order.
    let tok = 0;
    let chunk = 0;
    const work: [Live, number][] = [];
    for (const r of filling) {
      const c = r.todo[0];
      work.push([r, c]);
      tok += c;
      if (r.i === long) chunk += c;
    }
    const admit: Live[] = [];
    for (const r of waiting) {
      const c = r.todo[0];
      if (running.length + filling.length + admit.length >= MAX_SEQS || tok + c > MAX_BATCH_TOKENS) break;
      admit.push(r);
      work.push([r, c]);
      tok += c;
      if (r.i === long) chunk += c;
    }
    waiting = waiting.slice(admit.length);
    const decodes = running;
    const pairs = work.reduce((sum, [r, c]) => sum + (r.p - r.todo.reduce((a, b) => a + b, 0)) * c, 0);
    const dt = iterationTime(tok, decodes.length, pairs);
    iterations.push({ start: t, end: t + dt, chunk, other: tok - chunk, decodes: decodes.length, who: [...work.map(([r, c]): [number, number] => [r.i, c]), ...decodes.map((r): [number, number] => [r.i, 0])] });
    t += dt;
    for (const r of decodes) emit(r, t);
    const done: Live[] = [];
    filling = [...filling, ...admit];
    for (const [r] of work) {
      r.todo.shift();
      if (!r.todo.length) {
        emit(r, t);
        done.push(r);
      }
    }
    filling = filling.filter((r) => r.todo.length);
    running = [...running.filter((r) => Number.isNaN(r.finish)), ...done.filter((r) => Number.isNaN(r.finish))];
  }
  return { iterations, first: rs.map((r) => r.first), finish: rs.map((r) => r.finish), gaps };
}

export interface Summary {
  chunks: number;
  /** The long request's time to first token, seconds. */
  ttft: number;
  /** Longest gap between two tokens of any request, seconds. */
  maxGap: number;
  maxGapAt: number;
  /** Iterations that carried part of the long prompt. */
  carrying: number;
}

export function summarize(cuts: number[], res: Result = simulate(cuts)): Summary {
  let maxGap = 0;
  let maxGapAt = 0;
  for (const g of res.gaps) {
    if (g.gap > maxGap) {
      maxGap = g.gap;
      maxGapAt = g.t;
    }
  }
  return {
    chunks: chunks(cuts).length,
    ttft: res.first[LONG] - SLICE[LONG].arrival,
    maxGap,
    maxGapAt,
    carrying: res.iterations.filter((it) => it.chunk > 0).length,
  };
}

/** Cut positions every `size` tokens. */
export const every = (size: number, prompt = SLICE[LONG].prompt): number[] => {
  const out: number[] = [];
  for (let c = size; c < prompt; c += size) out.push(c);
  return out;
};
