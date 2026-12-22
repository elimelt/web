// A roofline model of one Llama 2 7B decoder layer split into kernels. Each
// operator reads and writes named tensors; a kernel is a run of adjacent
// operators. A kernel moves, once each, every tensor it reads that it does
// not produce, and every tensor it produces that is read outside it or must
// persist (the new keys and values for the KV cache, and the layer's
// output). Tensors produced and consumed inside one kernel stay on chip and
// cost no memory traffic. Fusion therefore never changes FLOPs and never
// increases bytes. The layer's time lower bound is the sum over kernels of
// max(FLOPs / peak, bytes / bandwidth).
//
// FLOP counts per element: RMSNorm 4 (square and accumulate, scale, weight),
// RoPE 3 on Q and K (a rotation of a pair is 4 multiplies and 2 adds), a
// residual add 1, SiLU-multiply 4 (exp, add, divide, multiply), a matrix
// multiplication 2 per multiply-accumulate. Attention counts QK^T and PV,
// 4 d FLOPs per query-key pair, causal in prefill; softmax is left out.
//
// The CPU roofs are measured (roofline-summary.json, four cores, FP32); the
// H100 roofs are NVIDIA's datasheet figures for dense BF16.

import summaryJson from "../../../../../../content/ml/serving-systems/performance-modeling/roofline-summary.json";

/** Llama 2 7B: hidden size, heads, head dimension, feed-forward size. No grouped-query attention. */
export const LLAMA7B = { d: 4096, heads: 32, dh: 128, f: 11008 };

export type MachineId = "cpu" | "h100";
export interface Machine {
  id: MachineId;
  label: string;
  /** GFLOP/s and GB/s. */
  peak: number;
  bw: number;
  /** Bytes per element at the machine's precision. */
  bytes: number;
  measured: boolean;
}

const cpu = (summaryJson as { threads: Record<string, { peaks: { avx512: { median: number } }; bandwidth: { DRAM: number } }> }).threads["4"];
export const MACHINES: Record<MachineId, Machine> = {
  cpu: { id: "cpu", label: "measured CPU, FP32", peak: cpu.peaks.avx512.median, bw: cpu.bandwidth.DRAM, bytes: 4, measured: true },
  h100: { id: "h100", label: "H100 SXM, BF16", peak: 989e3, bw: 3350, bytes: 2, measured: false },
};

export type Phase = "decode" | "prefill";
export interface Config {
  phase: Phase;
  /** Sequences in the batch. */
  batch: number;
  /** Tokens per sequence: the prompt in prefill, the tokens already cached in decode. */
  len: number;
  machine: MachineId;
}

export interface Op {
  id: string;
  label: string;
  /** A longer name for the readout and accessible labels. */
  name: string;
  reads: string[];
  writes: string[];
  flops: (c: Config) => number;
}

/** Tokens processed in one pass of the layer. */
export const tokens = (c: Config): number => (c.phase === "decode" ? c.batch : c.batch * c.len);

const { d, dh, f } = LLAMA7B;

/** Element counts of every tensor. Weights and the cache are read from memory; nothing else exists before the layer runs. */
export function sizes(c: Config): Record<string, number> {
  const T = tokens(c);
  return {
    x: T * d,
    g1: d,
    n1: T * d,
    Wqkv: 3 * d * d,
    q: T * d,
    k: T * d,
    v: T * d,
    rope: T * dh,
    qr: T * d,
    kr: T * d,
    cache: c.phase === "decode" ? 2 * c.batch * c.len * d : 0,
    o: T * d,
    Wo: d * d,
    a: T * d,
    h: T * d,
    g2: d,
    n2: T * d,
    Wgu: 2 * d * f,
    gt: T * f,
    up: T * f,
    act: T * f,
    Wd: f * d,
    dn: T * d,
    y: T * d,
  };
}

/** Readable names of the tensors, for the readout. */
export const TENSOR_NAMES: Record<string, string> = {
  x: "layer input",
  g1: "norm weights",
  n1: "normed input",
  Wqkv: "QKV weights",
  q: "Q",
  k: "K",
  v: "V",
  rope: "RoPE tables",
  qr: "rotated Q",
  kr: "rotated K",
  cache: "KV cache",
  o: "attention output",
  Wo: "O weights",
  a: "projected output",
  h: "residual stream",
  g2: "norm weights",
  n2: "normed stream",
  Wgu: "gate/up weights",
  gt: "gate",
  up: "up",
  act: "activation",
  Wd: "down weights",
  dn: "down output",
  y: "layer output",
};

/** Tensors that must reach memory even when produced and consumed inside one kernel. */
export const PERSISTENT = new Set(["kr", "v", "y"]);

/** Query-key pairs scored by attention, causal in prefill. */
export const pairs = (c: Config): number => (c.phase === "decode" ? c.batch * (c.len + 1) : (c.batch * c.len * (c.len + 1)) / 2);

export const OPS: Op[] = [
  { id: "norm1", label: "RMSNorm", name: "RMSNorm before attention", reads: ["x", "g1"], writes: ["n1"], flops: (c) => 4 * tokens(c) * d },
  { id: "qkv", label: "QKV", name: "QKV projection", reads: ["n1", "Wqkv"], writes: ["q", "k", "v"], flops: (c) => 2 * tokens(c) * d * 3 * d },
  { id: "rope", label: "RoPE", name: "rotary embedding of Q and K", reads: ["q", "k", "rope"], writes: ["qr", "kr"], flops: (c) => 3 * tokens(c) * 2 * d },
  { id: "attn", label: "Attention", name: "attention", reads: ["qr", "kr", "v", "cache"], writes: ["o"], flops: (c) => 4 * d * pairs(c) },
  { id: "oproj", label: "O proj", name: "output projection", reads: ["o", "Wo"], writes: ["a"], flops: (c) => 2 * tokens(c) * d * d },
  { id: "res1", label: "+ residual", name: "first residual add", reads: ["x", "a"], writes: ["h"], flops: (c) => tokens(c) * d },
  { id: "norm2", label: "RMSNorm", name: "RMSNorm before the MLP", reads: ["h", "g2"], writes: ["n2"], flops: (c) => 4 * tokens(c) * d },
  { id: "gateup", label: "Gate/Up", name: "gate and up projections", reads: ["n2", "Wgu"], writes: ["gt", "up"], flops: (c) => 2 * tokens(c) * d * 2 * f },
  { id: "silu", label: "SiLU ×", name: "SiLU-multiply", reads: ["gt", "up"], writes: ["act"], flops: (c) => 4 * tokens(c) * f },
  { id: "down", label: "Down", name: "down projection", reads: ["act", "Wd"], writes: ["dn"], flops: (c) => 2 * tokens(c) * f * d },
  { id: "res2", label: "+ residual", name: "second residual add", reads: ["h", "dn"], writes: ["y"], flops: (c) => tokens(c) * d },
];
export const NOPS = OPS.length;

/** A partition is the list of seams that are fused: fused[i] joins OPS[i] and OPS[i + 1]. */
export type Fused = boolean[];
export const unfused = (): Fused => new Array(NOPS - 1).fill(false);

/** Kernels as [first, last] operator indices, inclusive. */
export function kernelsOf(fused: Fused): [number, number][] {
  const out: [number, number][] = [];
  let start = 0;
  for (let i = 0; i < NOPS; i++) {
    if (i === NOPS - 1 || !fused[i]) {
      out.push([start, i]);
      start = i + 1;
    }
  }
  return out;
}

export interface Kernel {
  first: number;
  last: number;
  flops: number;
  bytes: number;
  /** Tensors moved: read from or written to memory. */
  reads: string[];
  writes: string[];
  intensity: number;
  computeTime: number;
  memoryTime: number;
  /** max of the two, in seconds. */
  time: number;
  bound: "memory" | "compute";
}

/** The traffic and time bound of one kernel covering OPS[first..last]. */
export function kernel(c: Config, first: number, last: number): Kernel {
  const S = MACHINES[c.machine].bytes;
  const size = sizes(c);
  const inside = OPS.slice(first, last + 1);
  const produced = new Set(inside.flatMap((o) => o.writes));
  const reads = [...new Set(inside.flatMap((o) => o.reads))].filter((t) => !produced.has(t));
  const outside = new Set([...OPS.slice(0, first), ...OPS.slice(last + 1)].flatMap((o) => o.reads));
  const writes = [...produced].filter((t) => PERSISTENT.has(t) || outside.has(t));
  const elements = [...reads, ...writes].reduce((s, t) => s + size[t], 0);
  const bytes = elements * S;
  const flops = inside.reduce((s, o) => s + o.flops(c), 0);
  const m = MACHINES[c.machine];
  const computeTime = flops / (m.peak * 1e9);
  const memoryTime = bytes / (m.bw * 1e9);
  return {
    first,
    last,
    flops,
    bytes,
    reads,
    writes,
    intensity: flops / bytes,
    computeTime,
    memoryTime,
    time: Math.max(computeTime, memoryTime),
    bound: computeTime >= memoryTime ? "compute" : "memory",
  };
}

export function evaluate(c: Config, fused: Fused): { kernels: Kernel[]; time: number; flops: number; bytes: number } {
  const kernels = kernelsOf(fused).map(([a, b]) => kernel(c, a, b));
  return {
    kernels,
    time: kernels.reduce((s, k) => s + k.time, 0),
    flops: kernels.reduce((s, k) => s + k.flops, 0),
    bytes: kernels.reduce((s, k) => s + k.bytes, 0),
  };
}

/** The roofline bound on attainable FLOP/s at intensity i, in FLOP/s. */
export const attainable = (m: Machine, i: number): number => Math.min(m.peak, m.bw * i) * 1e9;

/** The usual epilogue and prologue fusions: RMSNorm into the next GEMM, RoPE after QKV, SiLU after gate/up, each residual after its GEMM. */
export function commonFusion(): Fused {
  const f = unfused();
  const join = (a: string, b: string) => {
    const i = OPS.findIndex((o) => o.id === a);
    if (OPS[i + 1].id !== b) throw new Error(`${a} is not followed by ${b}`);
    f[i] = true;
  };
  join("norm1", "qkv");
  join("qkv", "rope");
  join("oproj", "res1");
  join("norm2", "gateup");
  join("gateup", "silu");
  join("down", "res2");
  return f;
}

export const BATCHES = [1, 2, 4, 8, 16, 32, 64, 128, 256];
export const LENGTHS = [128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768];
