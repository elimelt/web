// The parallelism planner: a per-GPU memory and step-time model for a dense
// or MoE transformer trained with tensor (TP, with sequence parallelism),
// context (CP), pipeline (PP), data (DP, with a ZeRO stage) and expert (EP)
// parallelism. A line-for-line port of planner.py in
// content/ml/training-systems/distributed/composing-parallelism/, whose
// docstrings state every closed form; the test checks this file against that
// planner's output on a grid of configurations. Nothing here is measured.

export interface Gpu {
  name: string;
  peak: number;
  capacity: number;
  nvl_bw: number;
  ib_bw: number;
  alpha_nvl: number;
  alpha_ib: number;
  gpus_per_node: number;
}

export interface Moe {
  n_dense: number;
  n_routed: number;
  n_shared: number;
  top_k: number;
  ffn_e: number;
  node_limit: number;
}

export interface ModelCfg {
  name: string;
  L: number;
  h: number;
  n_heads: number;
  n_kv: number;
  d_qk: number;
  d_v: number;
  ffn: number;
  V: number;
  attn_params?: number;
  attn_act_extra?: number;
  mla_recompute?: boolean;
  moe?: Moe | null;
}

export interface Precision {
  name: string;
  w: number;
  g: number;
  o: number;
  gc: number;
  act: number;
  fp8: boolean;
  fp8_expert_inputs?: boolean;
}

export const GPUS: Record<string, Gpu> = {
  h100: { name: "H100 SXM 80 GB", peak: 989e12, capacity: 80e9, nvl_bw: 450e9, ib_bw: 50e9, alpha_nvl: 3.4e-6, alpha_ib: 14e-6, gpus_per_node: 8 },
  h800: { name: "H800 (DeepSeek-V3 links)", peak: 989e12, capacity: 80e9, nvl_bw: 160e9, ib_bw: 50e9, alpha_nvl: 3.4e-6, alpha_ib: 14e-6, gpus_per_node: 8 },
};

function mlaParams(h = 7168, nh = 128, qLora = 1536, kvLora = 512, rope = 64, nope = 128, v = 128): number {
  return h * qLora + qLora + qLora * nh * (nope + rope) + h * (kvLora + rope) + kvLora + kvLora * nh * (nope + v) + nh * v * h;
}

export const MODELS: Record<string, ModelCfg> = {
  "llama3-8b": { name: "Llama 3 8B", L: 32, h: 4096, n_heads: 32, n_kv: 8, d_qk: 128, d_v: 128, ffn: 14336, V: 128000 },
  "llama3-70b": { name: "Llama 3 70B", L: 80, h: 8192, n_heads: 64, n_kv: 8, d_qk: 128, d_v: 128, ffn: 28672, V: 128000 },
  "llama3-405b": { name: "Llama 3 405B", L: 126, h: 16384, n_heads: 128, n_kv: 8, d_qk: 128, d_v: 128, ffn: 53248, V: 128000 },
  "deepseek-v3": {
    name: "DeepSeek-V3 (671B, 37B active)",
    L: 61,
    h: 7168,
    n_heads: 128,
    n_kv: 128,
    d_qk: 192,
    d_v: 128,
    ffn: 18432,
    V: 129280,
    attn_params: mlaParams(),
    attn_act_extra: 1536 + 512 + 64,
    mla_recompute: true,
    moe: { n_dense: 3, n_routed: 256, n_shared: 1, top_k: 8, ffn_e: 2048, node_limit: 4 },
  },
};

export const PRECISIONS: Record<string, Precision> = {
  bf16: { name: "BF16 mixed precision, FP32 Adam", w: 2, g: 2, o: 12, gc: 4, act: 2, fp8: false },
  "fp8-dsv3": { name: "FP8 GEMMs, FP32 master and grads, BF16 moments", w: 2, g: 4, o: 8, gc: 4, act: 2, fp8: true, fp8_expert_inputs: true },
  fp32: { name: "FP32 Adam", w: 4, g: 4, o: 8, gc: 4, act: 4, fp8: false },
};

export type Recompute = "none" | "selective" | "full";
export type Schedule = "1f1b" | "interleaved" | "dualpipe";

export interface Config {
  gpu: string | Gpu;
  model: string | ModelCfg;
  precision: string | Precision;
  world: number;
  tp: number;
  cp: number;
  pp: number;
  ep: number;
  seq: number;
  global_batch: number;
  micro_batch: number;
  zero: number;
  recompute: Recompute;
  schedule: Schedule;
  v: number;
  order: "dp-pp" | "pp-dp";
  efficiency: number;
  tp_style: "megatron" | "dtensor";
  stage_layers: number[] | null;
  overlap_ep: boolean;
}

export const DEFAULTS: Config = {
  gpu: "h100",
  model: "llama3-8b",
  precision: "bf16",
  world: 64,
  tp: 1,
  cp: 1,
  pp: 1,
  ep: 1,
  seq: 8192,
  global_batch: 256,
  micro_batch: 1,
  zero: 1,
  recompute: "selective",
  schedule: "1f1b",
  v: 1,
  order: "dp-pp",
  efficiency: 0.55,
  tp_style: "megatron",
  stage_layers: null,
  overlap_ep: false,
};

export interface Derived extends ModelCfg {
  moe: Moe | null;
  q_dim: number;
  k_dim: number;
  v_dim: number;
  o_dim: number;
  attn_params: number;
  attn_act_extra: number;
  dense_layer: number;
  moe_shared: number;
  moe_experts: number;
}

export function derived(mc: ModelCfg): Derived {
  const q_dim = mc.n_heads * mc.d_qk;
  const k_dim = mc.n_kv * mc.d_qk;
  const v_dim = mc.n_kv * mc.d_v;
  const o_dim = mc.n_heads * mc.d_v;
  const h = mc.h;
  const attn_params = mc.attn_params ?? h * (q_dim + k_dim + v_dim) + o_dim * h;
  const moe = mc.moe ?? null;
  const m: Derived = {
    ...mc,
    moe,
    q_dim,
    k_dim,
    v_dim,
    o_dim,
    attn_params,
    attn_act_extra: mc.attn_act_extra ?? 0,
    dense_layer: attn_params + 3 * h * mc.ffn + 2 * h,
    moe_shared: 0,
    moe_experts: 0,
  };
  if (moe) {
    m.moe_shared = attn_params + moe.n_shared * 3 * h * moe.ffn_e + h * moe.n_routed + 2 * h;
    m.moe_experts = moe.n_routed * 3 * h * moe.ffn_e;
  }
  return m;
}

export const isMoeLayer = (m: Derived, i: number): boolean => !!m.moe && i >= m.moe.n_dense;

export function totalParams(mc: ModelCfg): number {
  const m = derived(mc);
  let n = 2 * m.V * m.h + m.h;
  for (let i = 0; i < m.L; i++) n += isMoeLayer(m, i) ? m.moe_shared + m.moe_experts : m.dense_layer;
  return n;
}

/** Model FLOPs per token, forward and backward: [matmul part, attention part]. */
export function flopsPerToken(mc: ModelCfg, seq: number): [number, number] {
  const m = derived(mc);
  const h = m.h;
  let mat = 0;
  for (let i = 0; i < m.L; i++) {
    if (isMoeLayer(m, i)) mat += m.moe_shared + m.moe!.top_k * 3 * h * m.moe!.ffn_e;
    else mat += m.dense_layer;
  }
  mat += m.V * h;
  const attn = 6 * seq * m.n_heads * (m.d_qk + m.d_v) * m.L;
  return [6 * mat, attn];
}

export function layerSplit(L: number, pp: number, override: number[] | null): number[] {
  if (override && override.length === pp && override.reduce((a, b) => a + b, 0) === L) return [...override];
  const base = Math.floor(L / pp);
  const extra = L % pp;
  return Array.from({ length: pp }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Bytes saved for backward per token of one layer on one GPU (see planner.py). */
export function actPerToken(m: Derived, moeLayer: boolean, tp: number, prec: Precision, tpStyle: string, recompute: Recompute): number {
  const a = prec.act;
  const h = m.h;
  const qkvo = m.q_dim + m.k_dim + m.v_dim + m.o_dim + m.attn_act_extra;
  const lse = (4 * m.n_heads) / tp;
  const sel = recompute === "selective";
  let attn = (sel ? h : 2 * h) + qkvo;
  if (sel && m.mla_recompute) attn = h + m.o_dim + m.attn_act_extra;
  const xin = sel && prec.fp8_expert_inputs ? 0.5 : 1.0;
  const fm = sel ? 2 : 4;
  let b: number;
  if (!moeLayer) {
    const mlp = (sel ? h : 2 * h) + fm * m.ffn;
    b = (a * (attn + mlp)) / tp + lse;
  } else {
    const moe = m.moe!;
    const mlp = (sel ? h : 2 * h) + moe.n_shared * fm * moe.ffn_e + moe.top_k * (xin * h + fm * moe.ffn_e);
    b = (a * (attn + mlp)) / tp + lse + (4 * moe.n_routed) / tp;
  }
  if (tpStyle === "dtensor" && tp > 1 && !sel) b += a * (2 * (h - h / tp) + m.o_dim / tp);
  return b;
}

export type Axis = "tp" | "cp" | "pp" | "dp" | "edp" | "ep";

function axisStride(c: Config & { dp: number }, axis: Axis): number {
  const { tp, cp, pp, dp } = c;
  if (axis === "tp") return 1;
  if (axis === "cp") return tp;
  if (axis === "ep") return tp;
  if (axis === "edp") return tp * c.ep * (c.order === "pp-dp" ? pp : 1);
  if (c.order === "dp-pp") return axis === "dp" ? tp * cp : tp * cp * dp;
  return axis === "pp" ? tp * cp : tp * cp * pp;
}

export type Link = "nvlink" | "network" | "none";

function linkOf(c: Config & { dp: number }, g: Gpu, axis: Axis, size: number): Link {
  if (size <= 1) return "none";
  return axisStride(c, axis) * size <= g.gpus_per_node ? "nvlink" : "network";
}

export interface StageMemory {
  weights: number;
  grads: number;
  optimizer: number;
  activations: number;
  total: number;
  inflight: number;
  layers: number;
  param_elems: number;
}

export interface Comm {
  bytes: number;
  time: number;
  link: Link;
  ops: number;
  exposed: number;
  network_bytes?: number;
}

export interface Plan {
  ok: boolean;
  errors: string[];
  dp: number;
  edp: number;
  microbatches: number;
  schedule: Schedule;
  v: number;
  params_total: number;
  flops_per_token: number;
  flops_attention_share: number;
  memory: StageMemory;
  memory_stage: number;
  memory_stages: StageMemory[];
  capacity: number;
  oom: boolean;
  comm: Partial<Record<Axis, Comm>>;
  comm_stage: number;
  time: { compute: number; bubble: number; bubble_frac: number; exposed: number; step: number };
  tokens_per_s: number;
  mfu: number;
  hfu: number;
  ep_comm_to_compute: number | null;
  model_tflops_per_gpu: number;
}

/** Index of the first maximum, as Python's max(range(n), key=...) returns it. */
function argmax(n: number, key: (i: number) => number[]): number {
  let best = 0;
  let bk = key(0);
  for (let i = 1; i < n; i++) {
    const k = key(i);
    let gt = false;
    for (let j = 0; j < k.length; j++) {
      if (k[j] !== bk[j]) {
        gt = k[j] > bk[j];
        break;
      }
    }
    if (gt) {
      best = i;
      bk = k;
    }
  }
  return best;
}

export function plan(cfg: Partial<Config>): Plan {
  const c0: Config = { ...DEFAULTS, ...cfg };
  const g = typeof c0.gpu === "string" ? GPUS[c0.gpu] : c0.gpu;
  const mc = typeof c0.model === "string" ? MODELS[c0.model] : c0.model;
  const prec = typeof c0.precision === "string" ? PRECISIONS[c0.precision] : c0.precision;
  const m = derived(mc);
  const { tp, cp, pp, ep } = c0;
  const errors: string[] = [];
  if (c0.world % (tp * cp * pp)) errors.push("world size is not a multiple of tp × cp × pp");
  const dp = Math.max(1, Math.floor(c0.world / (tp * cp * pp)));
  const c = { ...c0, dp };
  const mb = c.micro_batch;
  if (c.global_batch % (dp * mb)) errors.push("global batch is not a multiple of dp × micro-batch");
  const mmb = Math.max(1, Math.floor(c.global_batch / (dp * mb)));
  const sched: Schedule = pp > 1 ? c.schedule : "1f1b";
  const v = sched === "interleaved" ? c.v : 1;
  if (sched === "dualpipe" && (pp % 2 || mmb % 2)) errors.push("DualPipe needs even pp and an even number of microbatches");
  if (c.seq % cp) errors.push("sequence length is not a multiple of cp");
  if (tp > m.n_heads || m.n_heads % tp) errors.push("attention heads are not divisible by tp");
  const moe = m.moe;
  if (ep > 1 && !moe) errors.push("ep > 1 needs an MoE model");
  if (moe && ((dp * cp) % ep || moe.n_routed % ep)) errors.push("ep must divide dp × cp and the number of routed experts");
  const edp = moe ? Math.max(1, Math.floor((dp * cp) / ep)) : 0;
  const nDp = dp * cp;
  const split = layerSplit(m.L, pp, c.stage_layers);
  const starts = split.map((_, i) => split.slice(0, i).reduce((x, y) => x + y, 0));
  const a = prec.act;
  const h = m.h;
  const nTok = (mb * c.seq) / cp;
  const fullRc = c.recompute === "full";
  const zero = c.zero;

  // per-stage parameters (elements on one GPU) and activations (bytes)
  const stages = split.map((layers, i) => {
    let pDense = 0;
    let pExp = 0;
    let actTok = 0;
    let actTokMax = 0;
    let flopsTok = 0;
    for (let li = starts[i]; li < starts[i] + layers; li++) {
      const moeL = isMoeLayer(m, li);
      if (moeL) {
        pDense += m.moe_shared / tp;
        pExp += m.moe_experts / (ep * tp);
        flopsTok += 6 * (m.moe_shared + moe!.top_k * 3 * h * moe!.ffn_e);
      } else {
        pDense += m.dense_layer / tp;
        flopsTok += 6 * m.dense_layer;
      }
      flopsTok += 6 * c.seq * m.n_heads * (m.d_qk + m.d_v);
      actTok += actPerToken(m, moeL, tp, prec, c.tp_style, c.recompute);
      actTokMax = Math.max(actTokMax, actPerToken(m, moeL, tp, prec, c.tp_style, "none"));
    }
    if (i === 0) pDense += (m.V * h) / tp;
    if (i === pp - 1) {
      pDense += (m.V * h) / tp + h;
      flopsTok += 6 * m.V * h;
    }
    return { layers, pDense, pExp, actTok, actTokMax, flopsTok };
  });

  const inflight = (i: number): number => {
    if (pp === 1) return 1;
    if (sched === "dualpipe") return Math.min(pp + 1, 2 * mmb);
    const base = Math.min(pp - i, mmb);
    return sched === "interleaved" ? base * (1 + (pp - 1) / (pp * v)) : base;
  };

  const shardBytes = (P: number, n: number): [number, number, number] => {
    const w = prec.w * P;
    const gr = prec.g * P;
    const o = prec.o * P;
    n = Math.max(1, n);
    if (zero === 0) return [w, gr, o];
    if (zero === 1 || pp > 1) return [w, gr, o / n];
    if (zero === 2) return [w, gr / n, o / n];
    return [w / n, gr / n, o / n];
  };

  const memStages: StageMemory[] = stages.map((s, i) => {
    let Pd: number, Pe: number, nd: number, ne: number, actLayersTok: number;
    if (sched === "dualpipe") {
      const j = pp - 1 - i;
      Pd = s.pDense + stages[j].pDense;
      Pe = s.pExp + stages[j].pExp;
      nd = 2 * nDp;
      ne = 2 * edp;
      actLayersTok = (s.actTok + stages[j].actTok) / 2;
    } else {
      Pd = s.pDense;
      Pe = s.pExp;
      nd = nDp;
      ne = edp;
      actLayersTok = s.actTok;
    }
    const [wd, gd, od] = shardBytes(Pd, nd);
    const [we, ge, oe] = Pe ? shardBytes(Pe, ne) : [0, 0, 0];
    let transient = 0;
    if (zero === 3 && pp === 1) {
      const perLayer = (Pd + Pe) / Math.max(1, s.layers);
      transient = 2 * perLayer * prec.w * (1 - 1 / Math.max(1, nd));
    }
    const fl = inflight(i);
    let stored = fullRc ? (fl * nTok * s.layers * a * h) / tp + nTok * s.actTokMax : fl * nTok * actLayersTok;
    if (i === pp - 1) stored += (nTok * 4 * m.V) / tp;
    const total = wd + we + gd + ge + od + oe + transient + stored;
    return {
      weights: wd + we + transient,
      grads: gd + ge,
      optimizer: od + oe,
      activations: stored,
      total,
      inflight: fl,
      layers: s.layers,
      param_elems: Pd + Pe,
    };
  });
  const worst = argmax(pp, (i) => [memStages[i].total]);

  // compute
  const tokensStep = c.global_batch * c.seq;
  const [matT, attnT] = flopsPerToken(mc, c.seq);
  const modelFlops = (matT + attnT) * tokensStep;
  const tokGpuLayers = (mmb * mb * c.seq) / (tp * cp);
  const peak = g.peak;
  const eff = c.efficiency;
  let comp = stages.map((s) => {
    const fl = s.flopsTok * tokGpuLayers;
    let attnPart = c.seq * 6 * m.n_heads * (m.d_qk + m.d_v) * s.layers * tokGpuLayers;
    let matPart = fl - attnPart;
    if (fullRc) {
      matPart *= 4 / 3;
      attnPart *= 4 / 3;
    }
    const rateMat = peak * eff * (prec.fp8 ? 2 : 1);
    return matPart / rateMat + attnPart / (peak * eff);
  });
  if (sched === "dualpipe") comp = comp.map((x, i) => (x + comp[pp - 1 - i]) / 2);
  const tComp = Math.max(...comp);
  const bubble = pp === 1 ? 0 : sched === "dualpipe" ? (2 * (pp / 2 - 1)) / (3 * mmb) : (pp - 1) / (v * mmb);
  const tBwd = tComp * (2 / 3);

  // communication per GPU per step, on the busiest stage
  const nMoe = (i: number) => {
    let k = 0;
    for (let li = starts[i]; li < starts[i] + split[i]; li++) if (isMoeLayer(m, li)) k++;
    return k;
  };
  const s0 = argmax(pp, (i) => [stages[i].layers, nMoe(i), -i]);
  const st = stages[s0];
  const moeLayers = nMoe(s0);
  const comm: Partial<Record<Axis, Comm>> = {};
  const add = (axis: Axis, kind: "ar" | "ag" | "rs" | "p2p", nbytes: number, n: number, count: number) => {
    const lk = linkOf(c, g, axis, n);
    if (n <= 1 || nbytes <= 0) return;
    const [bw, al] = lk === "nvlink" ? [g.nvl_bw, g.alpha_nvl] : [g.ib_bw, g.alpha_ib];
    const steps = (kind === "ar" ? 2 * (n - 1) : kind === "ag" || kind === "rs" ? n - 1 : 1) * count;
    const e = (comm[axis] ??= { bytes: 0, time: 0, link: lk, ops: 0, exposed: 0 });
    e.bytes += nbytes;
    e.time += nbytes / bw + steps * al;
    e.ops += count;
  };
  const ring = (n: number) => (n - 1) / n;
  if (tp > 1) {
    const perMbOps = (fullRc ? 12 : 8) * st.layers + (s0 === 0 ? 2 : 0) + (s0 === pp - 1 ? 2 : 0);
    const cnt = perMbOps * mmb;
    add("tp", "ag", cnt * ring(tp) * nTok * h * a, tp, cnt);
  }
  if (cp > 1) {
    const kvShard = Math.min(tp, m.n_kv);
    const per = ((cp - 1) * nTok * (m.k_dim + m.v_dim)) / kvShard * a;
    const cnt = (fullRc ? 3 : 2) * st.layers * mmb;
    add("cp", "ag", cnt * per, cp, cnt);
  }
  if (pp > 1) {
    const per = (nTok * h * a) / tp;
    const cnt = pp === 2 && v === 1 ? mmb : 2 * mmb * v;
    add("pp", "p2p", cnt * per, 2, cnt);
  }
  for (const [axis, P0, n0] of [
    ["dp", st.pDense, nDp],
    ["edp", st.pExp, edp],
  ] as const) {
    let P = P0;
    let n = n0;
    if (sched === "dualpipe") {
      P = 2 * P;
      n = 2 * n;
    }
    if (n <= 1 || P <= 0) continue;
    const gb = P * prec.gc;
    const wb = P * prec.w;
    if (zero === 0) add(axis, "ar", 2 * ring(n) * gb, n, 1);
    else if (zero === 1 || pp > 1) {
      add(axis, "rs", ring(n) * gb, n, 1);
      add(axis, "ag", ring(n) * wb, n, 1);
    } else if (zero === 2) {
      add(axis, "rs", mmb * ring(n) * gb, n, mmb);
      add(axis, "ag", mmb * ring(n) * wb, n, mmb);
    } else {
      add(axis, "rs", mmb * ring(n) * gb, n, mmb);
      add(axis, "ag", 2 * mmb * ring(n) * wb, n, 2 * mmb);
    }
  }
  let epRatio: number | null = null;
  if (ep > 1 && moeLayers) {
    const tok = nTok / tp;
    const k = moe!.top_k;
    const dispB = prec.fp8 ? 1 : a;
    let perLayerBytes = tok * k * h * (dispB + a + a + a) * ring(ep);
    if (fullRc) perLayerBytes += tok * k * h * (dispB + a) * ring(ep);
    const span = Math.ceil((ep * axisStride(c, "ep")) / g.gpus_per_node);
    const cnt = (fullRc ? 6 : 4) * moeLayers * mmb;
    const lk: Link = span <= 1 ? "nvlink" : "network";
    const e = (comm.ep ??= { bytes: 0, time: 0, link: lk, ops: 0, exposed: 0 });
    let tEp: number;
    let ibBytes: number;
    if (span <= 1) {
      tEp = (perLayerBytes * moeLayers * mmb) / g.nvl_bw;
      ibBytes = 0;
    } else {
      const M = moe!.node_limit || 0;
      const Nn = span;
      const netCopies = ((M ? Math.min(M, Nn) : k) * (Nn - 1)) / Nn;
      const fracNet = netCopies / (k * ring(ep));
      ibBytes = perLayerBytes * fracNet;
      const nvlBytes = perLayerBytes;
      tEp = Math.max(ibBytes / g.ib_bw, nvlBytes / g.nvl_bw) * moeLayers * mmb;
      ibBytes *= moeLayers * mmb;
    }
    tEp += cnt * (span > 1 ? g.alpha_ib : g.alpha_nvl);
    e.bytes += perLayerBytes * moeLayers * mmb;
    e.network_bytes = ibBytes;
    e.time += tEp;
    e.ops += cnt;
    let moeFl = 6 * (m.moe_shared + k * 3 * h * moe!.ffn_e) + 6 * c.seq * m.n_heads * (m.d_qk + m.d_v);
    moeFl *= (mb * c.seq) / (tp * cp);
    const tLayer = moeFl / (peak * eff * (prec.fp8 ? 2 : 1));
    epRatio = tEp / (moeLayers * mmb) / tLayer;
  }

  // exposure
  let exposedSum = 0;
  for (const axis of Object.keys(comm) as Axis[]) {
    const e = comm[axis]!;
    let x: number;
    if (axis === "dp" || axis === "edp") {
      const window = pp === 1 ? tBwd : tBwd / mmb;
      x = Math.max(0, e.time - window);
    } else if (axis === "ep" && c.overlap_ep) x = 0;
    else x = e.time;
    e.exposed = x;
    exposedSum += x;
  }
  const tStep = tComp * (1 + bubble) + exposedSum;
  const mfu = modelFlops / (tStep * c.world * peak);
  const hfu = mfu * (fullRc ? 4 / 3 : 1);
  return {
    ok: errors.length === 0,
    errors,
    dp,
    edp,
    microbatches: mmb,
    schedule: sched,
    v,
    params_total: totalParams(mc),
    flops_per_token: matT + attnT,
    flops_attention_share: attnT / (matT + attnT),
    memory: memStages[worst],
    memory_stage: worst,
    memory_stages: memStages,
    capacity: g.capacity,
    oom: memStages[worst].total > g.capacity,
    comm,
    comm_stage: s0,
    time: { compute: tComp, bubble: tComp * bubble, bubble_frac: bubble, exposed: exposedSum, step: tStep },
    tokens_per_s: tokensStep / tStep,
    mfu,
    hfu,
    ep_comm_to_compute: epRatio,
    model_tflops_per_gpu: modelFlops / tStep / c.world / 1e12,
  };
}

/** The published configurations (see planner.py PUBLISHED for the sources and the assumed values). */
export const PUBLISHED: Record<string, { label: string; cfg: Partial<Config>; reportedMfu?: number }> = {
  "llama3-405b-8k": {
    label: "Llama 3 405B, 8,192 GPUs",
    reportedMfu: 0.43,
    cfg: { model: "llama3-405b", gpu: "h100", precision: "bf16", world: 8192, tp: 8, cp: 1, pp: 16, ep: 1, seq: 8192, global_batch: 2048, micro_batch: 1, zero: 2, recompute: "selective", schedule: "interleaved", v: 4, order: "pp-dp", stage_layers: [7, ...Array(14).fill(8), 7], overlap_ep: false },
  },
  "llama3-405b-16k": {
    label: "Llama 3 405B, 16,384 GPUs",
    reportedMfu: 0.41,
    cfg: { model: "llama3-405b", gpu: "h100", precision: "bf16", world: 16384, tp: 8, cp: 1, pp: 16, ep: 1, seq: 8192, global_batch: 2048, micro_batch: 1, zero: 2, recompute: "selective", schedule: "interleaved", v: 4, order: "pp-dp", stage_layers: [7, ...Array(14).fill(8), 7], overlap_ep: false },
  },
  "llama3-405b-128k": {
    label: "Llama 3 405B, 128K context",
    reportedMfu: 0.38,
    cfg: { model: "llama3-405b", gpu: "h100", precision: "bf16", world: 16384, tp: 8, cp: 16, pp: 16, ep: 1, seq: 131072, global_batch: 128, micro_batch: 1, zero: 2, recompute: "selective", schedule: "interleaved", v: 4, order: "pp-dp", stage_layers: [7, ...Array(14).fill(8), 7], overlap_ep: false },
  },
  "deepseek-v3": {
    label: "DeepSeek-V3, 2,048 H800s",
    cfg: { model: "deepseek-v3", gpu: "h800", precision: "fp8-dsv3", world: 2048, tp: 1, cp: 1, pp: 16, ep: 64, seq: 4096, global_batch: 15360, micro_batch: 1, zero: 1, recompute: "selective", schedule: "dualpipe", v: 1, order: "dp-pp", stage_layers: null, overlap_ep: true },
  },
};
