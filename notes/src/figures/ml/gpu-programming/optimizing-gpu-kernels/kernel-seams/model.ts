// One Llama 2 7B layer as a chain of operators. A kernel is a run of
// neighbours: it moves, once each, every tensor it reads and does not produce,
// and every tensor it produces that is read outside it or has to stay (the new
// keys and values, and the layer's output). Its time on an H100 is at least
// the longer of its arithmetic and its traffic; every launch adds 0.9 µs.
//
// FLOP per element: RMSNorm 4, RoPE 3 on Q and K, a residual add 1, SiLU and
// multiply 4, a matrix product 2 per multiply-add; attention 4d per
// query-key pair, causal when reading; softmax is left out.

const d = 4096;
const head = 128;
const f = 11008;
const PEAK = 989e12;
const HBM = 3.35e12;
const BYTES = 2;
/** µs per kernel: NVIDIA's V100 took 3.8 per kernel launched back to back, 2.9 of them running. */
export const LAUNCH = 0.9;

export interface Work {
  /** Tokens the layer takes in, and tokens already in the cache. */
  tokens: number;
  cached: number;
}
export const WRITE: Work = { tokens: 1, cached: 1024 };
export const READ: Work = { tokens: 4096, cached: 0 };

/** Elements of every tensor. */
export function sizes({ tokens: T, cached }: Work): Record<string, number> {
  const row = Object.fromEntries(["x", "n1", "q", "k", "v", "qr", "kr", "o", "a", "h", "n2", "dn", "y"].map((t) => [t, T * d]));
  const wide = Object.fromEntries(["gate", "up", "act"].map((t) => [t, T * f]));
  return { ...row, ...wide, g1: d, g2: d, rope: T * head, Wqkv: 3 * d * d, Wo: d * d, Wgu: 2 * d * f, Wd: d * f, cache: 2 * cached * d };
}

/** Query-key pairs: every token looks at the cache, itself and the tokens before it. */
const pairs = ({ tokens: T, cached }: Work): number => T * cached + (T * (T + 1)) / 2;

export interface Op {
  id: string;
  label: string;
  reads: string[];
  writes: string[];
  flop: (w: Work) => number;
}
export const OPS: Op[] = [
  { id: "norm1", label: "norm", reads: ["x", "g1"], writes: ["n1"], flop: (w) => 4 * w.tokens * d },
  { id: "qkv", label: "Q, K, V", reads: ["n1", "Wqkv"], writes: ["q", "k", "v"], flop: (w) => 6 * w.tokens * d * d },
  { id: "rope", label: "rotate", reads: ["q", "k", "rope"], writes: ["qr", "kr"], flop: (w) => 6 * w.tokens * d },
  { id: "attn", label: "attention", reads: ["qr", "kr", "v", "cache"], writes: ["o"], flop: (w) => 4 * d * pairs(w) },
  { id: "oproj", label: "project", reads: ["o", "Wo"], writes: ["a"], flop: (w) => 2 * w.tokens * d * d },
  { id: "res1", label: "add", reads: ["x", "a"], writes: ["h"], flop: (w) => w.tokens * d },
  { id: "norm2", label: "norm", reads: ["h", "g2"], writes: ["n2"], flop: (w) => 4 * w.tokens * d },
  { id: "gateup", label: "gate, up", reads: ["n2", "Wgu"], writes: ["gate", "up"], flop: (w) => 4 * w.tokens * d * f },
  { id: "silu", label: "SiLU", reads: ["gate", "up"], writes: ["act"], flop: (w) => 4 * w.tokens * f },
  { id: "down", label: "down", reads: ["act", "Wd"], writes: ["dn"], flop: (w) => 2 * w.tokens * d * f },
  { id: "res2", label: "add", reads: ["h", "dn"], writes: ["y"], flop: (w) => w.tokens * d },
];
const KEPT = new Set(["kr", "v", "y"]);

/** joined[i]: operators i and i + 1 share a kernel. */
export type Joined = boolean[];
export const apart = (): Joined => OPS.slice(1).map(() => false);
/** Every norm, rotation, activation and add goes with the matrix product beside it. */
export const usual = (): Joined => OPS.slice(1).map((_, i) => [0, 1, 4, 6, 7, 9].includes(i));

export function kernels(joined: Joined): [number, number][] {
  const out: [number, number][] = [];
  let first = 0;
  OPS.forEach((_, i) => {
    if (i === OPS.length - 1 || !joined[i]) {
      out.push([first, i]);
      first = i + 1;
    }
  });
  return out;
}

export function kernel(w: Work, first: number, last: number): { flop: number; bytes: number; us: number } {
  const inside = OPS.slice(first, last + 1);
  const made = new Set(inside.flatMap((o) => o.writes));
  const elsewhere = new Set([...OPS.slice(0, first), ...OPS.slice(last + 1)].flatMap((o) => o.reads));
  const moved = [...new Set(inside.flatMap((o) => o.reads))].filter((t) => !made.has(t)).concat([...made].filter((t) => KEPT.has(t) || elsewhere.has(t)));
  const size = sizes(w);
  const bytes = moved.reduce((n, t) => n + size[t], 0) * BYTES;
  const flop = inside.reduce((n, o) => n + o.flop(w), 0);
  return { flop, bytes, us: Math.max(flop / PEAK, bytes / HBM) * 1e6 };
}

export interface Total {
  /** Least time of the kernels themselves, and of their launches, in µs. */
  run: number;
  launch: number;
}
export function total(w: Work, joined: Joined): Total {
  const ks = kernels(joined);
  return { run: ks.reduce((n, [a, b]) => n + kernel(w, a, b).us, 0), launch: ks.length * LAUNCH };
}
