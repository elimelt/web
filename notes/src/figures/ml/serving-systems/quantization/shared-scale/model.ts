// The recorded layer behind the note: 24 tokens by 2,048 inputs of one linear
// layer in T5 v1.1 base, and 16 columns of its weights. The inputs are cut
// into tiles, every tile is rounded with one scale, and the layer's output is
// compared with the exact one. No DOM; checked against shared_scales.py.

export interface LayerData {
  tokens: string[];
  n_in: number;
  x_f16: string;
  w_bf16: string;
}

export interface Layer {
  tokens: string[];
  T: number;
  N: number;
  C: number;
  X: Float64Array;
  W: Float64Array;
  Y: Float64Array;
}

export type Format = "int8" | "fp8";

export interface Cut {
  words: number;
  channels: number;
  format: Format;
  /** How many of the loudest numbers are kept exactly, outside every scale. */
  out: number;
}

export interface View {
  cut: Cut;
  scales: number;
  /** Bits per number, with a 16-bit scale for each tile. */
  bits: number;
  error: number[];
  /** Average error of the words without a loud number. */
  quiet: number;
  /** The largest input of each word that still shares a scale. */
  largest: number[];
  /** Positions of the numbers taken out, loudest first. */
  taken: number[];
  /** Position of the loudest number that is left. */
  loudest: number;
  rounded: Float64Array;
}

export const WORDS = [24, 12, 8, 6, 4, 3, 2, 1];
export const CHANNELS = Array.from({ length: 12 }, (_, k) => 2 ** (11 - k));
export const START: Cut = { words: 24, channels: 2048, format: "int8", out: 0 };
export const MAX_OUT = 16;
/** Rows of " the" and ",", the two words with a number above 1,000. */
export const LOUD = [14, 16];

function u16(b64: string): Uint16Array {
  const s = atob(b64);
  return Uint16Array.from({ length: s.length >> 1 }, (_, i) => s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8));
}

export function half(h: number): number {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  return e === 0 ? s * f * 2 ** -24 : s * (1 + f / 1024) * 2 ** (e - 15);
}

function matmul(X: Float64Array, W: Float64Array, T: number, N: number, C: number): Float64Array {
  const Y = new Float64Array(T * C);
  for (let t = 0; t < T; t++)
    for (let j = 0; j < N; j++) {
      const x = X[t * N + j];
      if (x === 0) continue;
      for (let c = 0; c < C; c++) Y[t * C + c] += x * W[j * C + c];
    }
  return Y;
}

export function loadLayer(d: LayerData): Layer {
  const X = Float64Array.from(u16(d.x_f16), half);
  const raw = u16(d.w_bf16);
  const W = Float64Array.from(new Float32Array(Uint32Array.from(raw, (h) => h << 16).buffer));
  const N = d.n_in;
  const T = X.length / N;
  const C = W.length / N;
  return { tokens: d.tokens, T, N, C, X, W, Y: matmul(X, W, T, N, C) };
}

/** Nearest whole number, a half to the even one. */
export function nearest(v: number): number {
  const r = Math.round(v);
  return Math.abs(v - Math.trunc(v)) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** Nearest FP8 E4M3 value: 3 mantissa bits, largest 448, steps of 2^-9 below 2^-6. */
export function nearestE4M3(v: number): number {
  const a = Math.abs(v);
  const e = Math.max(Math.floor(Math.log2(Math.max(a, 2 ** -9))), -6);
  const step = 2 ** (e - 3);
  return Math.sign(v) * Math.min(nearest(a / step) * step, 448);
}

export const TOP: Record<Format, number> = { int8: 127, fp8: 448 };

/** Rounds x with one scale for each tile of words x channels. */
export function roundTiles(x: Float64Array, T: number, N: number, { words, channels, format }: Cut): Float64Array {
  const q = new Float64Array(x.length);
  const to = format === "fp8" ? nearestE4M3 : nearest;
  for (let t0 = 0; t0 < T; t0 += words)
    for (let j0 = 0; j0 < N; j0 += channels) {
      let top = 0;
      for (let t = t0; t < t0 + words; t++) for (let j = j0; j < j0 + channels; j++) top = Math.max(top, Math.abs(x[t * N + j]));
      if (top === 0) continue;
      const scale = top / TOP[format];
      for (let t = t0; t < t0 + words; t++) for (let j = j0; j < j0 + channels; j++) q[t * N + j] = to(x[t * N + j] / scale) * scale;
    }
  return q;
}

function argmax(x: Float64Array): number {
  let best = 0;
  for (let i = 1; i < x.length; i++) if (Math.abs(x[i]) > Math.abs(x[best])) best = i;
  return best;
}

export function view(L: Layer, cut: Cut): View {
  const { T, N, C } = L;
  const rest = L.X.slice();
  const taken: number[] = [];
  for (let k = 0; k < cut.out; k++) {
    const i = argmax(rest);
    taken.push(i);
    rest[i] = 0;
  }
  const rounded = roundTiles(rest, T, N, cut);
  const largest = Array.from({ length: T }, (_, t) => rest[t * N + argmax(rest.subarray(t * N, (t + 1) * N))]);
  const loudest = argmax(rest);
  for (const i of taken) rounded[i] = L.X[i];
  const Yq = matmul(rounded, L.W, T, N, C);
  const error = Array.from({ length: T }, (_, t) => {
    let off = 0;
    let all = 0;
    for (let c = 0; c < C; c++) {
      off += (Yq[t * C + c] - L.Y[t * C + c]) ** 2;
      all += L.Y[t * C + c] ** 2;
    }
    return Math.sqrt(off / all);
  });
  const quietErr = error.filter((_, t) => !LOUD.includes(t));
  const scales = (T / cut.words) * (N / cut.channels);
  return {
    cut,
    scales,
    bits: 8 + (16 * scales) / (T * N),
    error,
    quiet: quietErr.reduce((a, b) => a + b, 0) / quietErr.length,
    largest,
    taken,
    loudest,
    rounded,
  };
}
