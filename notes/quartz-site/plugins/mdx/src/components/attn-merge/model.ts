// Online softmax over one real attention row, and the log-sum-exp merge of
// partial attention states. No DOM here: render.ts, client.ts and the test
// all run these functions. Everything is computed in float64; the measured
// FP16/BF16/FP32 errors are in the note's results.json, not here.

export interface RowData {
  layer: number;
  head: number;
  keys: number;
  rises32: number;
  logits: number[];
  v_f16_b64: string;
  dh: number;
  ref: number[];
}

export interface Row {
  layer: number;
  head: number;
  keys: number;
  dh: number;
  logits: number[];
  /** values, row-major [keys][dh] */
  v: Float64Array;
  /** float64 attention output computed by measure.py from the same stored data */
  ref: number[];
}

/** IEEE half precision bits to a number. */
export function f16(h: number): number {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  if (e === 0) return s * f * 2 ** -24;
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * 2 ** (e - 15);
}

function b64bytes(b64: string): Uint8Array {
  if (typeof atob === "function") {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Node, for the build and the tests
  return new Uint8Array((globalThis as any).Buffer.from(b64, "base64"));
}

export function decodeRow(d: RowData): Row {
  const bytes = b64bytes(d.v_f16_b64);
  const n = d.keys * d.dh;
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) v[i] = f16(bytes[2 * i] | (bytes[2 * i + 1] << 8));
  return { layer: d.layer, head: d.head, keys: d.keys, dh: d.dh, logits: d.logits, v, ref: d.ref };
}

/** Exact softmax(s[lo:hi]) @ V[lo:hi], subtracting the true max. */
export function exact(row: Row, lo = 0, hi = row.keys): number[] {
  let m = -Infinity;
  for (let j = lo; j < hi; j++) m = Math.max(m, row.logits[j]);
  const o = new Array(row.dh).fill(0);
  let l = 0;
  for (let j = lo; j < hi; j++) {
    const p = Math.exp(row.logits[j] - m);
    l += p;
    for (let c = 0; c < row.dh; c++) o[c] += p * row.v[j * row.dh + c];
  }
  return o.map((x) => x / l);
}

export function relErr(a: number[], b: number[]): number {
  let num = 0;
  let den = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - b[i]) ** 2;
    den += b[i] ** 2;
  }
  return Math.sqrt(num / den);
}

/** A partial attention state over a key range: unnormalized output, max and sum. */
export interface State {
  lo: number;
  hi: number;
  /** sum_j exp(s_j - m) v_j */
  o: number[];
  m: number;
  /** sum_j exp(s_j - m) */
  l: number;
}

export interface Step {
  block: number;
  lo: number;
  hi: number;
  blockMax: number;
  /** the reference point before and after this block */
  mBefore: number;
  m: number;
  /** the true running max after this block */
  trueMax: number;
  /** factor the accumulators were multiplied by, 1 if no rescale */
  scale: number;
  rescaled: boolean;
  /** the max rose but by no more than tau, so the rescale was skipped */
  skipped: boolean;
  l: number;
  /** o / l after this block */
  out: number[];
  /** relative difference from exact attention over keys [0, hi) */
  err: number;
}

/**
 * Streams K/V blocks in position order with online softmax (FlashAttention-2
 * order: accumulate unnormalized, divide at the end). With tau set, the
 * reference point m moves only when a block's max exceeds it by more than
 * tau, as in FlashAttention-4; otherwise exp(s - m) may exceed 1, by at most
 * e^tau.
 */
export function stream(row: Row, block: number, tau: number | null = null): Step[] {
  const steps: Step[] = [];
  let m = -Infinity;
  let trueMax = -Infinity;
  let l = 0;
  const o = new Array(row.dh).fill(0);
  for (let lo = 0, b = 0; lo < row.keys; lo += block, b++) {
    const hi = Math.min(row.keys, lo + block);
    let bm = -Infinity;
    for (let j = lo; j < hi; j++) bm = Math.max(bm, row.logits[j]);
    const mBefore = m;
    const rose = b > 0 && bm > trueMax;
    trueMax = Math.max(trueMax, bm);
    let mNew = m;
    if (b === 0) mNew = bm;
    else if (tau === null ? bm > m : bm - m > tau) mNew = bm;
    const rescaled = b > 0 && mNew !== m;
    const scale = rescaled ? Math.exp(m - mNew) : 1;
    if (rescaled) {
      l *= scale;
      for (let c = 0; c < row.dh; c++) o[c] *= scale;
    }
    m = mNew;
    for (let j = lo; j < hi; j++) {
      const p = Math.exp(row.logits[j] - m);
      l += p;
      for (let c = 0; c < row.dh; c++) o[c] += p * row.v[j * row.dh + c];
    }
    const out = o.map((x) => x / l);
    steps.push({ block: b, lo, hi, blockMax: bm, mBefore, m, trueMax, scale, rescaled, skipped: rose && !rescaled, l, out, err: relErr(out, exact(row, 0, hi)) });
  }
  return steps;
}

/** One worker's state over keys [lo, hi), computed by streaming. */
export function chunkState(row: Row, lo: number, hi: number, block = 32): State {
  let m = -Infinity;
  let l = 0;
  const o = new Array(row.dh).fill(0);
  for (let a = lo; a < hi; a += block) {
    const b = Math.min(hi, a + block);
    let bm = -Infinity;
    for (let j = a; j < b; j++) bm = Math.max(bm, row.logits[j]);
    const mNew = Math.max(m, bm);
    const scale = m === -Infinity ? 0 : Math.exp(m - mNew);
    l *= scale;
    for (let c = 0; c < row.dh; c++) o[c] *= scale;
    m = mNew;
    for (let j = a; j < b; j++) {
      const p = Math.exp(row.logits[j] - m);
      l += p;
      for (let c = 0; c < row.dh; c++) o[c] += p * row.v[j * row.dh + c];
    }
  }
  return { lo, hi, o, m, l };
}

/** The merge: the state of the union of two disjoint key ranges. */
export function merge2(a: State, b: State): State {
  const m = Math.max(a.m, b.m);
  const wa = Math.exp(a.m - m);
  const wb = Math.exp(b.m - m);
  return {
    lo: Math.min(a.lo, b.lo),
    hi: Math.max(a.hi, b.hi),
    o: a.o.map((x, i) => wa * x + wb * b.o[i]),
    m,
    l: wa * a.l + wb * b.l,
  };
}

export const normalize = (s: State): number[] => s.o.map((x) => x / s.l);

/** log-sum-exp of the range, the form kernels store: lse = m + ln l. */
export const lse = (s: State): number => s.m + Math.log(s.l);

export interface Split {
  chunks: State[];
  merged: number[];
  err: number;
  /** each chunk's share of the softmax mass in the merged result */
  share: number[];
}

/** Split-KV (Flash-Decoding): S independent chunks, then one merge. */
export function splitKV(row: Row, S: number, block = 32): Split {
  const chunks: State[] = [];
  for (let i = 0; i < S; i++) {
    const lo = Math.round((i * row.keys) / S);
    const hi = Math.round(((i + 1) * row.keys) / S);
    if (hi > lo) chunks.push(chunkState(row, lo, hi, block));
  }
  const total = chunks.reduce(merge2);
  const merged = normalize(total);
  const L = Math.exp(lse(total));
  return { chunks, merged, err: relErr(merged, exact(row)), share: chunks.map((c) => Math.exp(lse(c)) / L) };
}

/** Block steps after the first where the max rises, and how many rises exceed tau. */
export function rescaleCounts(row: Row, block: number, tau: number): { rises: number; needed: number } {
  const st = stream(row, block, tau);
  return { rises: st.filter((s) => s.rescaled || s.skipped).length, needed: st.filter((s) => s.rescaled).length };
}

/** FlashAttention-4's threshold: log2(256) = 8 in base 2, which is 8 ln 2 in natural log. */
export const TAU = 8 * Math.LN2;
