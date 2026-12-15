// Tensor parallelism of one MLP, Z = GeLU(X A) B, run on t simulated ranks
// with real small matrices. A is split by columns and B by rows (Megatron-LM,
// Shoeybi et al. 2019, Section 3). Without sequence parallelism the input X is
// replicated and the partial products are summed by one AllReduce (g); the
// backward pass sums the input gradient with another AllReduce (f). With
// sequence parallelism (Korthikanti et al. 2022, Section 4.2.2) X arrives
// sharded by rows (tokens), is all-gathered before the column-parallel
// matmul, and the partial products are reduce-scattered back to row shards;
// the backward pass all-gathers dZ, all-gathers X again for the weight
// gradient (Megatron-LM saves only the shard), and reduce-scatters dX.
//
// Everything here is free of the DOM so the tests and render.ts can run it.

import { mulberry32 } from "../../shared/random";

export type Matrix = number[][];
export const S = 4; // tokens (rows of X)
export const H = 4; // hidden size
export const FFN = 8; // MLP width
export const BYTES = 4; // FP32 elements
export const DEGREES = [1, 2, 4] as const;
export type Degree = (typeof DEGREES)[number];

export type Op = "all_reduce" | "all_gather" | "reduce_scatter";

export interface Shown {
  name: string;
  m: Matrix;
  /** How this tensor relates to the unsplit one on this rank. */
  kind: "replicated" | "row shard" | "column shard" | "partial sum" | "full";
  fresh: boolean;
}

export interface Collective {
  op: Op;
  what: string;
  /** Elements in one rank's input to the collective. */
  inElems: number;
  /** Bytes one rank sends under a ring implementation. */
  bytesPerRank: number;
  formula: string;
}

export interface Step {
  phase: "forward" | "backward";
  title: string;
  text: string;
  ranks: Shown[][];
  collective?: Collective;
  /** Present on the last step of each phase: largest error against the unsplit computation. */
  check?: { label: string; maxAbsErr: number }[];
}

// ---------------------------------------------------------------- algebra

export const zeros = (r: number, c: number): Matrix => Array.from({ length: r }, () => new Array(c).fill(0));
export const matmul = (a: Matrix, b: Matrix): Matrix =>
  a.map((row) => b[0].map((_, j) => row.reduce((acc, v, k) => acc + v * b[k][j], 0)));
export const transpose = (a: Matrix): Matrix => a[0].map((_, j) => a.map((row) => row[j]));
export const add = (a: Matrix, b: Matrix): Matrix => a.map((row, i) => row.map((v, j) => v + b[i][j]));
export const map = (a: Matrix, f: (v: number) => number): Matrix => a.map((row) => row.map(f));
export const mul = (a: Matrix, b: Matrix): Matrix => a.map((row, i) => row.map((v, j) => v * b[i][j]));
export const cols = (a: Matrix, c0: number, c1: number): Matrix => a.map((row) => row.slice(c0, c1));
export const rows = (a: Matrix, r0: number, r1: number): Matrix => a.slice(r0, r1).map((row) => row.slice());
export const vcat = (parts: Matrix[]): Matrix => parts.flatMap((p) => p.map((row) => row.slice()));
export const hcat = (parts: Matrix[]): Matrix => parts[0].map((_, k) => parts.flatMap((p) => p[k]));
export const maxAbsDiff = (a: Matrix, b: Matrix): number => Math.max(...a.flatMap((row, i) => row.map((v, j) => Math.abs(v - b[i][j]))));

/** GeLU, tanh approximation (as in GPT-2 and Megatron-LM's bias_gelu fusion). */
const K = Math.sqrt(2 / Math.PI);
export const gelu = (x: number): number => 0.5 * x * (1 + Math.tanh(K * (x + 0.044715 * x ** 3)));
export function geluGrad(x: number): number {
  const u = K * (x + 0.044715 * x ** 3);
  const th = Math.tanh(u);
  return 0.5 * (1 + th) + 0.5 * x * (1 - th * th) * K * (1 + 3 * 0.044715 * x * x);
}

// ------------------------------------------------------------------ inputs

export interface Inputs {
  X: Matrix; // S x H
  A: Matrix; // H x FFN
  B: Matrix; // FFN x H
  G: Matrix; // dL/dZ, S x H
}

/** Values rounded to one decimal so the figure's numbers stay readable. */
export function inputs(seed = 7): Inputs {
  const rnd = mulberry32(seed);
  const m = (r: number, c: number) => Array.from({ length: r }, () => Array.from({ length: c }, () => Math.round((rnd() * 2 - 1) * 10) / 10));
  return { X: m(S, H), A: m(H, FFN), B: m(FFN, H), G: m(S, H) };
}

/** The unsplit computation, used by the figure's own equality check. */
export function unsplit(x: Inputs) {
  const U = matmul(x.X, x.A);
  const Y = map(U, gelu);
  const Z = matmul(Y, x.B);
  const dY = matmul(x.G, transpose(x.B));
  const dU = mul(dY, map(U, geluGrad));
  return { U, Y, Z, dB: matmul(transpose(Y), x.G), dA: matmul(transpose(x.X), dU), dX: matmul(dU, transpose(x.A)) };
}

// ------------------------------------------------------------- collectives

export function ringBytes(op: Op, inElems: number, t: number): number {
  if (t === 1) return 0;
  if (op === "all_reduce") return (2 * (t - 1) * inElems * BYTES) / t;
  if (op === "all_gather") return (t - 1) * inElems * BYTES; // inElems: the local shard
  return ((t - 1) * inElems * BYTES) / t; // reduce_scatter, inElems: the full input
}

const FORMULA: Record<Op, string> = {
  all_reduce: "2(t − 1)/t · s·h · 4 B",
  all_gather: "(t − 1)/t · s·h · 4 B",
  reduce_scatter: "(t − 1)/t · s·h · 4 B",
};

function collective(op: Op, what: string, inElems: number, t: number): Collective {
  return { op, what, inElems, bytesPerRank: ringBytes(op, inElems, t), formula: FORMULA[op] };
}

/** Closed form for the whole forward and backward pass, in bytes per rank. */
export function closedFormBytes(t: number, sp: boolean): number {
  const unit = ((t - 1) / t) * S * H * BYTES; // one AllGather or ReduceScatter of an s x h activation
  return sp ? 5 * unit : 4 * unit; // TP: two AllReduces (2 units each); SP: AG, RS forward, AG, AG, RS backward
}

// ------------------------------------------------------------------ steps

const sh = (name: string, m: Matrix, kind: Shown["kind"], fresh = false): Shown => ({ name, m, kind, fresh });

export function steps(t: Degree, sp: boolean, x: Inputs = inputs()): Step[] {
  const out: Step[] = [];
  const ref = unsplit(x);
  const w = FFN / t;
  const r = S / t;
  const R = Array.from({ length: t }, (_, i) => i);
  const sub = (base: string, i: number) => (t === 1 ? base : `${base}${i + 1}`);

  // Shards of the weights.
  const A = R.map((i) => cols(x.A, i * w, (i + 1) * w));
  const B = R.map((i) => rows(x.B, i * w, (i + 1) * w));
  const Xs = R.map((i) => rows(x.X, i * r, (i + 1) * r));

  // ---- forward
  if (sp && t > 1) {
    out.push({
      phase: "forward",
      title: "Input sharded by tokens",
      text: `Under sequence parallelism the residual stream is split along the sequence: rank i holds ${r} of the ${S} rows of X. LayerNorm and dropout before this point ran on those rows only.`,
      ranks: R.map((i) => [sh(sub("X", i), Xs[i], "row shard", true)]),
    });
    out.push({
      phase: "forward",
      title: "g: AllGather X",
      text: "The column-parallel matmul needs every token, so X is all-gathered along the sequence. Megatron-LM keeps only the shard for the backward pass.",
      ranks: R.map((i) => [sh(sub("X", i), Xs[i], "row shard"), sh("X", x.X, "replicated", true)]),
      collective: collective("all_gather", "X along the sequence", r * H, t),
    });
  } else {
    out.push({
      phase: "forward",
      title: t === 1 ? "Input" : "f: X replicated",
      text:
        t === 1
          ? "One device holds X and both weight matrices."
          : "Every rank holds the whole input X. The operator f is the identity in the forward pass; its backward is an AllReduce.",
      ranks: R.map(() => [sh("X", x.X, t === 1 ? "full" : "replicated", true)]),
    });
  }
  const U = R.map((i) => matmul(x.X, A[i]));
  const Y = U.map((u) => map(u, gelu));
  out.push({
    phase: "forward",
    title: "Column-parallel X·A, then GeLU",
    text:
      t === 1
        ? "Y = GeLU(X A)."
        : `Rank i holds ${w} of the ${FFN} columns of A and computes Yi = GeLU(X Ai). GeLU acts on each element, so GeLU applied to the column blocks equals the column blocks of GeLU(X A), and no communication is needed. Splitting A by rows instead would give partial sums, and GeLU(P1 + P2) is not GeLU(P1) + GeLU(P2).`,
    ranks: R.map((i) => [sh(sub("A", i), A[i], t === 1 ? "full" : "column shard"), sh(sub("Y", i), Y[i], t === 1 ? "full" : "column shard", true)]),
  });
  const P = R.map((i) => matmul(Y[i], B[i]));
  out.push({
    phase: "forward",
    title: "Row-parallel Y·B",
    text:
      t === 1
        ? "Z = Y B."
        : `Rank i holds the ${w} rows of B that match its columns of Y and computes Pi = Yi Bi, an s × h matrix. Z is the sum of the ${t} partial products.`,
    ranks: R.map((i) => [sh(sub("B", i), B[i], t === 1 ? "full" : "row shard"), sh(t === 1 ? "Z" : sub("P", i), P[i], t === 1 ? "full" : "partial sum", true)]),
  });
  const Z = P.reduce((acc, p) => add(acc, p), zeros(S, H));
  if (t > 1) {
    if (sp) {
      out.push({
        phase: "forward",
        title: "g-bar: ReduceScatter",
        text: "The partial products are summed and scattered by rows: rank i receives the finished rows of Z for its tokens, ready for the dropout, residual add and LayerNorm that follow.",
        ranks: R.map((i) => [sh(sub("P", i), P[i], "partial sum"), sh(sub("Z", i), rows(Z, i * r, (i + 1) * r), "row shard", true)]),
        collective: collective("reduce_scatter", "the partial sums of Z", S * H, t),
        check: [{ label: "Z rows against the unsplit Z", maxAbsErr: maxAbsDiff(Z, ref.Z) }],
      });
    } else {
      out.push({
        phase: "forward",
        title: "g: AllReduce",
        text: "One AllReduce sums the partial products, and every rank holds the finished Z, as every rank held X.",
        ranks: R.map((i) => [sh(sub("P", i), P[i], "partial sum"), sh("Z", Z, "replicated", true)]),
        collective: collective("all_reduce", "the partial sums of Z", S * H, t),
        check: [{ label: "Z against the unsplit Z", maxAbsErr: maxAbsDiff(Z, ref.Z) }],
      });
    }
  } else {
    out[out.length - 1].check = [{ label: "Z against the unsplit Z", maxAbsErr: maxAbsDiff(Z, ref.Z) }];
  }

  // ---- backward: dL/dZ = G
  const Gs = R.map((i) => rows(x.G, i * r, (i + 1) * r));
  if (sp && t > 1) {
    out.push({
      phase: "backward",
      title: "Backward of g-bar: AllGather dZ",
      text: "The gradient arrives sharded by tokens, like Z. The backward of a ReduceScatter is an AllGather, so every rank gets the whole dZ.",
      ranks: R.map((i) => [sh(sub("dZ", i), Gs[i], "row shard"), sh("dZ", x.G, "replicated", true)]),
      collective: collective("all_gather", "dZ along the sequence", r * H, t),
    });
    out.push({
      phase: "backward",
      title: "AllGather X again",
      text: "The weight gradient dAi = Xᵀ dUi needs every token of X, and only the shard was saved, so Megatron-LM gathers X a second time and overlaps it with the dX matmul. Keeping the gathered X instead removes this collective and costs t times the memory for that input.",
      ranks: R.map((i) => [sh(sub("X", i), Xs[i], "row shard"), sh("X", x.X, "replicated", true)]),
      collective: collective("all_gather", "X, for the weight gradient", r * H, t),
    });
  } else {
    out.push({
      phase: "backward",
      title: t === 1 ? "Backward input" : "Backward of g: identity",
      text: t === 1 ? "dZ = ∂L/∂Z." : "The backward of an AllReduce in the forward pass is the identity: every rank already holds the whole dZ.",
      ranks: R.map(() => [sh("dZ", x.G, t === 1 ? "full" : "replicated", true)]),
    });
  }
  const dY = R.map((i) => matmul(x.G, transpose(B[i])));
  const dU = R.map((i) => mul(dY[i], map(U[i], geluGrad)));
  const dB = R.map((i) => matmul(transpose(Y[i]), x.G));
  const dA = R.map((i) => matmul(transpose(x.X), dU[i]));
  out.push({
    phase: "backward",
    title: "Local weight gradients",
    text:
      t === 1
        ? "dB = Yᵀ dZ and dA = Xᵀ (dZ Bᵀ ⊙ GeLU′(X A))."
        : "Each rank computes the gradients of its own shards with no communication: dBi = Yiᵀ dZ and dAi = Xᵀ dUi with dUi = dZ Biᵀ ⊙ GeLU′(X Ai).",
    ranks: R.map((i) => [sh(sub("dB", i), dB[i], t === 1 ? "full" : "row shard", true), sh(sub("dA", i), dA[i], t === 1 ? "full" : "column shard", true)]),
  });
  const dXp = R.map((i) => matmul(dU[i], transpose(A[i])));
  const dX = dXp.reduce((acc, p) => add(acc, p), zeros(S, H));
  const gradChecks = (dXerr: number) => [
    { label: "dA (shards joined) against the unsplit dA", maxAbsErr: maxAbsDiff(hcat(dA), ref.dA) },
    { label: "dB (shards stacked) against the unsplit dB", maxAbsErr: maxAbsDiff(vcat(dB), ref.dB) },
    { label: "dX against the unsplit dX", maxAbsErr: dXerr },
  ];
  out.push({
    phase: "backward",
    title: t === 1 ? "Input gradient" : "Partial input gradients",
    text: t === 1 ? "dX = dU Aᵀ." : "dX = dU Aᵀ is a sum over the FFN columns, so each rank holds the partial sum dUi Aiᵀ.",
    ranks: R.map((i) => [sh(t === 1 ? "dX" : sub("dX′", i), dXp[i], t === 1 ? "full" : "partial sum", true)]),
    check: t === 1 ? gradChecks(maxAbsDiff(dX, ref.dX)) : undefined,
  });
  if (t > 1) {
    if (sp) {
      out.push({
        phase: "backward",
        title: "Backward of g: ReduceScatter dX",
        text: "The backward of the forward AllGather is a ReduceScatter: the partial dX are summed and each rank keeps the rows of its tokens, which flow into the sequence-parallel LayerNorm's backward.",
        ranks: R.map((i) => [sh(sub("dX′", i), dXp[i], "partial sum"), sh(sub("dX", i), rows(dX, i * r, (i + 1) * r), "row shard", true)]),
        collective: collective("reduce_scatter", "the partial sums of dX", S * H, t),
        check: gradChecks(maxAbsDiff(dX, ref.dX)),
      });
    } else {
      out.push({
        phase: "backward",
        title: "Backward of f: AllReduce dX",
        text: "f was the identity in the forward pass; its backward sums the partial input gradients, so every rank holds the whole dX for the replicated LayerNorm before it.",
        ranks: R.map((i) => [sh(sub("dX′", i), dXp[i], "partial sum"), sh("dX", dX, "replicated", true)]),
        collective: collective("all_reduce", "the partial sums of dX", S * H, t),
        check: gradChecks(maxAbsDiff(dX, ref.dX)),
      });
    }
  }
  return out;
}

export function totalBytes(st: Step[], upTo = st.length - 1): number {
  return st.slice(0, upTo + 1).reduce((acc, s) => acc + (s.collective?.bytesPerRank ?? 0), 0);
}
