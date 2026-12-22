// The transpose kernel's memory lines as data: a small expression language
// for the index expressions, the launch they run in, and the costs of their
// warp instructions under the documented rules, free of the DOM.
//
// - Global memory: a warp's accesses are serviced by as many 32-byte sectors
//   as cover the addresses its lanes touch (CUDA C++ Best Practices Guide,
//   "Coalesced Access to Global Memory").
// - Shared memory: 32 banks, successive 4-byte words in successive banks; a
//   request needs as many passes (wavefronts) as the largest number of
//   distinct words one bank must deliver (CUDA C++ Programming Guide,
//   compute capability 5.x and later).
//
// Expressions are parsed into closures, never passed to eval.

import { mulberry32 } from "../../shared/random";

// ---- Expressions ------------------------------------------------------------

export const VARS = ["threadIdx.x", "threadIdx.y", "blockIdx.x", "blockIdx.y", "blockDim.x", "blockDim.y", "N", "TILE", "j", "row", "col"] as const;
export type Var = (typeof VARS)[number];
export type Env = Record<Var, number>;
export type Fn = (env: Env) => number;

export class ParseError extends Error {}

/** C integer division and remainder: truncate toward zero. */
const div = (a: number, b: number): number => {
  if (b === 0) throw new RangeError("division by zero");
  return Math.trunc(a / b);
};
const rem = (a: number, b: number): number => {
  if (b === 0) throw new RangeError("division by zero");
  return a % b;
};

/** Parses an integer expression over VARS with + - * / % and parentheses. */
export function parse(src: string, allowed: readonly Var[] = VARS): Fn {
  const toks = src.match(/\s*([A-Za-z_][A-Za-z_0-9]*(?:\.[xy])?|\d+|[-+*/%()]|\S)/g)?.map((t) => t.trim()) ?? [];
  let i = 0;
  const peek = () => toks[i];
  const next = () => toks[i++];
  const atom = (): Fn => {
    const t = next();
    if (t === undefined) throw new ParseError("expression ends early");
    if (t === "(") {
      const e = sum();
      if (next() !== ")") throw new ParseError("missing )");
      return e;
    }
    if (t === "-") {
      const e = atom();
      return (env) => -e(env);
    }
    if (/^\d+$/.test(t)) {
      const v = Number(t);
      return () => v;
    }
    if ((allowed as readonly string[]).includes(t)) {
      const name = t as Var;
      return (env) => env[name];
    }
    if (/^[A-Za-z_]/.test(t)) throw new ParseError(`unknown name ${t}`);
    throw new ParseError(`unexpected ${t}`);
  };
  const product = (): Fn => {
    let left = atom();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = next();
      const a = left;
      const b = atom();
      left = op === "*" ? (env) => a(env) * b(env) : op === "/" ? (env) => div(a(env), b(env)) : (env) => rem(a(env), b(env));
    }
    return left;
  };
  const sum = (): Fn => {
    let left = product();
    while (peek() === "+" || peek() === "-") {
      const op = next();
      const a = left;
      const b = product();
      left = op === "+" ? (env) => a(env) + b(env) : (env) => a(env) - b(env);
    }
    return left;
  };
  if (!toks.length) throw new ParseError("empty");
  const f = sum();
  if (i < toks.length) throw new ParseError(`unexpected ${toks[i]}`);
  return f;
}

// ---- Kernels ------------------------------------------------------------------

export const TILE = 32;
export const LANES = 32;
export const BANKS = 32;

export interface Launch {
  block: [number, number];
  /** Grid size for an N x N matrix. */
  grid: (n: number) => [number, number];
  /** Values the loop variable j takes, for an N x N matrix. */
  loop: (n: number) => number[];
  /** The launch line shown in the code. */
  text: string;
  loopText: string;
}

export interface Source {
  col: string;
  row: string;
  load: string;
  store: string;
  /** Shared-memory tile: null for a kernel without one. */
  tile: null | { width: 32 | 33; wr: string; wc: string; rr: string; rc: string };
}

export interface Preset {
  id: string;
  label: string;
  launch: Launch;
  src: Source;
  /** Course demo time for this kernel, ms (8192 x 8192 FP32). */
  ms: number;
}

const steps = (count: number, step: number): number[] => Array.from({ length: Math.max(0, count) }, (_, k) => k * step);

const LAUNCH_ROWBLOCK: Launch = {
  block: [1024, 1],
  grid: (n) => [n, 1],
  loop: (n) => steps(Math.floor(n / 1024), 1),
  text: "transpose<<<N, 1024>>>",
  loopText: "for (int j = 0; j < N / blockDim.x; ++j)",
};
const LAUNCH_ELEMENT: Launch = {
  block: [32, 8],
  grid: (n) => [Math.ceil(n / 32), Math.ceil(n / 8)],
  loop: () => [0],
  text: "dim3 block(32, 8); grid(N / 32, N / 8)",
  loopText: "",
};
const LAUNCH_TILED: Launch = {
  block: [32, 8],
  grid: (n) => [Math.ceil(n / 32), Math.ceil(n / 32)],
  loop: () => steps(TILE / 8, 8),
  text: "dim3 block(32, 8); grid(N / 32, N / 32)",
  loopText: "for (int j = 0; j < TILE; j += blockDim.y)",
};

const TILED_SRC = (width: 32 | 33): Source => ({
  col: "blockIdx.x * TILE + threadIdx.x",
  row: "blockIdx.y * TILE + threadIdx.y",
  load: "(row + j) * N + col",
  store: "(blockIdx.x * TILE + threadIdx.y + j) * N + blockIdx.y * TILE + threadIdx.x",
  tile: { width, wr: "threadIdx.y + j", wc: "threadIdx.x", rr: "threadIdx.x", rc: "threadIdx.y + j" },
});

/** The four kernels of the note, with the course demo's times. */
export const PRESETS: Preset[] = [
  {
    id: "first",
    label: "First attempt",
    launch: LAUNCH_ROWBLOCK,
    src: { col: "threadIdx.x * (N / blockDim.x) + j", row: "blockIdx.x", load: "row * N + col", store: "col * N + row", tile: null },
    ms: 3.65,
  },
  {
    id: "rows",
    label: "Coalesced reads",
    launch: LAUNCH_ELEMENT,
    src: { col: "blockIdx.x * blockDim.x + threadIdx.x", row: "blockIdx.y * blockDim.y + threadIdx.y", load: "row * N + col", store: "col * N + row", tile: null },
    ms: 1.4,
  },
  { id: "tiled", label: "Tiled", launch: LAUNCH_TILED, src: TILED_SRC(32), ms: 0.312 },
  { id: "padded", label: "Tiled, padded", launch: LAUNCH_TILED, src: TILED_SRC(33), ms: 0.28 },
];

/** PyTorch's a.t().contiguous() in the course demo, ms. */
export const PYTORCH_MS = 0.561;

export interface Compiled {
  col: Fn;
  row: Fn;
  load: Fn;
  store: Fn;
  tile: null | { width: number; wr: Fn; wc: Fn; rr: Fn; rc: Fn };
}

export type Field = "col" | "row" | "load" | "store" | "wr" | "wc" | "rr" | "rc";

export interface CompileResult {
  ok: boolean;
  compiled?: Compiled;
  errors: Partial<Record<Field, string>>;
}

const BASE: Var[] = ["threadIdx.x", "threadIdx.y", "blockIdx.x", "blockIdx.y", "blockDim.x", "blockDim.y", "N", "TILE", "j"];

export function compile(src: Source): CompileResult {
  const errors: Partial<Record<Field, string>> = {};
  const one = (field: Field, text: string, vars: Var[]): Fn => {
    try {
      return parse(text, vars);
    } catch (e) {
      errors[field] = e instanceof Error ? e.message : String(e);
      return () => 0;
    }
  };
  const withRC: Var[] = [...BASE, "row", "col"];
  const compiled: Compiled = {
    col: one("col", src.col, BASE),
    row: one("row", src.row, BASE),
    load: one("load", src.load, withRC),
    store: one("store", src.store, withRC),
    tile: src.tile
      ? {
          width: src.tile.width,
          wr: one("wr", src.tile.wr, withRC),
          wc: one("wc", src.tile.wc, withRC),
          rr: one("rr", src.tile.rr, withRC),
          rc: one("rc", src.tile.rc, withRC),
        }
      : null,
  };
  return { ok: Object.keys(errors).length === 0, compiled, errors };
}

// ---- One warp instruction -----------------------------------------------------

export interface WarpId {
  bx: number;
  by: number;
  /** Warp index within the block. */
  w: number;
  j: number;
}

export interface WarpAccess {
  /** Element (4-byte word) indices, one per lane, for each of the four lines. */
  load: number[];
  store: number[];
  wr: number[] | null;
  rr: number[] | null;
}

function envFor(c: Compiled, launch: Launch, n: number, id: WarpId, lane: number): Env {
  const [bdx, bdy] = launch.block;
  const t = id.w * LANES + lane;
  const env: Env = {
    "threadIdx.x": t % bdx,
    "threadIdx.y": Math.floor(t / bdx),
    "blockIdx.x": id.bx,
    "blockIdx.y": id.by,
    "blockDim.x": bdx,
    "blockDim.y": bdy,
    N: n,
    TILE,
    j: id.j,
    row: 0,
    col: 0,
  };
  env.col = c.col(env);
  env.row = c.row(env);
  return env;
}

export function warpAccess(c: Compiled, launch: Launch, n: number, id: WarpId): WarpAccess {
  const load: number[] = [];
  const store: number[] = [];
  const wr: number[] = [];
  const rr: number[] = [];
  for (let lane = 0; lane < LANES; lane++) {
    const env = envFor(c, launch, n, id, lane);
    load.push(c.load(env));
    store.push(c.store(env));
    if (c.tile) {
      wr.push(c.tile.wr(env) * c.tile.width + c.tile.wc(env));
      rr.push(c.tile.rr(env) * c.tile.width + c.tile.rc(env));
    }
  }
  return { load, store, wr: c.tile ? wr : null, rr: c.tile ? rr : null };
}

/** Distinct 32-byte sectors covering 4-byte words. */
export const sectors = (words: number[]): number[] => [...new Set(words.map((w) => Math.floor(w / 8)))].sort((a, b) => a - b);

/** Distinct words per bank, and the wavefronts the request needs. */
export function banks(words: number[]): { perBank: number[]; wavefronts: number } {
  const perBank = new Array<number>(BANKS).fill(0);
  for (const w of new Set(words)) perBank[((w % BANKS) + BANKS) % BANKS] += 1;
  return { perBank, wavefronts: Math.max(...perBank) };
}

// ---- Costs over the launch ---------------------------------------------------------

export interface LineCost {
  /** Warp instructions in the whole launch. */
  requests: number;
  /** Mean sectors (global) or wavefronts (shared) per request over the sample. */
  perRequest: number;
  /** Sectors or wavefronts a request needs at best. */
  ideal: number;
}

export interface Costs {
  n: number;
  load: LineCost;
  store: LineCost;
  wr: LineCost | null;
  rr: LineCost | null;
  /** Bytes in the global sectors the launch transfers, load plus store. */
  traffic: number;
  /** The same if every request were coalesced: 2 N^2 x 4 bytes. */
  idealTraffic: number;
  sampled: number;
}

export function requestCount(launch: Launch, n: number): number {
  const [gx, gy] = launch.grid(n);
  const warps = Math.ceil((launch.block[0] * launch.block[1]) / LANES);
  return gx * gy * warps * launch.loop(n).length;
}

/** The warp instructions the costs are averaged over: a fixed pseudo-random sample of the launch. */
export function sample(launch: Launch, n: number, count = 256, seed = 7): WarpId[] {
  const [gx, gy] = launch.grid(n);
  const warps = Math.ceil((launch.block[0] * launch.block[1]) / LANES);
  const js = launch.loop(n);
  if (!js.length) return [];
  const rand = mulberry32(seed);
  const pick = (k: number) => Math.min(k - 1, Math.floor(rand() * k));
  const out: WarpId[] = [{ bx: 0, by: 0, w: 0, j: js[0] }];
  while (out.length < count) out.push({ bx: pick(gx), by: pick(gy), w: pick(warps), j: js[pick(js.length)] });
  return out;
}

/** Warp requests the costs average over. */
export const SAMPLE = 256;

export function costs(c: Compiled, launch: Launch, n: number, count = SAMPLE): Costs {
  const ids = sample(launch, n, count);
  const requests = requestCount(launch, n);
  let ls = 0;
  let ss = 0;
  let ws = 0;
  let rs = 0;
  for (const id of ids) {
    const a = warpAccess(c, launch, n, id);
    ls += sectors(a.load).length;
    ss += sectors(a.store).length;
    if (a.wr && a.rr) {
      ws += banks(a.wr).wavefronts;
      rs += banks(a.rr).wavefronts;
    }
  }
  const k = Math.max(1, ids.length);
  const line = (sum: number, ideal: number): LineCost => ({ requests, perRequest: sum / k, ideal });
  const load = line(ls, 4);
  const store = line(ss, 4);
  return {
    n,
    load,
    store,
    wr: c.tile ? line(ws, 1) : null,
    rr: c.tile ? line(rs, 1) : null,
    traffic: (load.perRequest + store.perRequest) * requests * 32,
    idealTraffic: 2 * n * n * 4,
    sampled: ids.length,
  };
}

// ---- Does it transpose? ------------------------------------------------------------

export type Check = { ok: true } | { ok: false; why: string };

/**
 * Runs the kernel on an n x n matrix whose element k holds k, block by
 * block, with a shared tile per block and __syncthreads() between the
 * phases, and compares the output with the transpose.
 */
export function check(c: Compiled, launch: Launch, n: number): Check {
  const size = n * n;
  const out = new Float64Array(size).fill(-1);
  const [gx, gy] = launch.grid(n);
  const [bdx, bdy] = launch.block;
  const js = launch.loop(n);
  const tileLen = c.tile ? TILE * c.tile.width : 0;
  const tile = new Float64Array(tileLen);
  const env: Env = { "threadIdx.x": 0, "threadIdx.y": 0, "blockIdx.x": 0, "blockIdx.y": 0, "blockDim.x": bdx, "blockDim.y": bdy, N: n, TILE, j: 0, row: 0, col: 0 };
  const bad = (what: string, v: number, lim: number) => ({ ok: false as const, why: `${what} index ${v} is outside 0 to ${lim - 1}` });
  try {
    for (let by = 0; by < gy; by++) {
      for (let bx = 0; bx < gx; bx++) {
        env["blockIdx.x"] = bx;
        env["blockIdx.y"] = by;
        tile.fill(-1);
        for (const phase of c.tile ? [0, 1] : [0]) {
          for (let ty = 0; ty < bdy; ty++) {
            for (let tx = 0; tx < bdx; tx++) {
              env["threadIdx.x"] = tx;
              env["threadIdx.y"] = ty;
              for (const j of js) {
                env.j = j;
                env.col = c.col(env);
                env.row = c.row(env);
                if (!c.tile) {
                  const li = c.load(env);
                  const si = c.store(env);
                  if (li < 0 || li >= size) return bad("input", li, size);
                  if (si < 0 || si >= size) return bad("output", si, size);
                  out[si] = li;
                } else if (phase === 0) {
                  const li = c.load(env);
                  const wi = c.tile.wr(env) * c.tile.width + c.tile.wc(env);
                  if (li < 0 || li >= size) return bad("input", li, size);
                  if (wi < 0 || wi >= tileLen) return bad("tile", wi, tileLen);
                  tile[wi] = li;
                } else {
                  const ri = c.tile.rr(env) * c.tile.width + c.tile.rc(env);
                  const si = c.store(env);
                  if (ri < 0 || ri >= tileLen) return bad("tile", ri, tileLen);
                  if (si < 0 || si >= size) return bad("output", si, size);
                  out[si] = tile[ri];
                }
              }
            }
          }
        }
      }
    }
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message : String(e) };
  }
  let wrong = 0;
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (out[col * n + r] !== r * n + col) wrong++;
  return wrong ? { ok: false, why: `${wrong.toLocaleString("en-US")} of ${size.toLocaleString("en-US")} output elements are wrong` } : { ok: true };
}

/** The size the figure counts costs at, and the size it checks correctness on. */
export const N_COUNT = 8192;
export const N_CHECK = 1024;
