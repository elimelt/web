// One output of a real layer: 2,048 weights w, the usual size of each one's
// input, and 24 recorded inputs. A weight's score is
//   cos(a) log|w| + sin(a) log(size of its input)
// and the lowest share is removed. tilt_data.py holds the same in numpy.

export interface TiltData {
  tokens: string[];
  x_f16: string;
  w_bf16: string;
  rms_f16: string;
}

export interface Layer {
  n: number;
  /** log10 of |w| and of the input's rms */
  across: Float64Array;
  up: Float64Array;
  /** products[t * n + j]: what weight j adds to the output at token t */
  products: Float64Array;
  size: number;
  loud: number;
}

export interface Cut {
  kept: Uint8Array;
  /** The cut is the line cos(a) across + sin(a) up = level. Null if nothing goes. */
  level: number | null;
  removed: number;
  off: number;
}

const words = (b64: string): Uint16Array => {
  const s = atob(b64);
  const out = new Uint16Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8);
  return out;
};

const half = (h: number): number => {
  const sign = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 31;
  const f = h & 1023;
  return sign * (e === 0 ? f * 2 ** -24 : e === 31 ? (f ? NaN : Infinity) : (1 + f / 1024) * 2 ** (e - 15));
};

const bfloat = (codes: Uint16Array): Float32Array => new Float32Array(Uint32Array.from(codes, (v) => v << 16).buffer);

export function load(d: TiltData): Layer {
  const w = bfloat(words(d.w_bf16));
  const rms = Float64Array.from(words(d.rms_f16), half);
  const n = w.length;
  const products = Float64Array.from(words(d.x_f16), half);
  for (let i = 0; i < products.length; i++) products[i] *= w[i % n];
  let size = 0;
  for (let t = 0; t < products.length; t += n) size += products.subarray(t, t + n).reduce((a, b) => a + b, 0) ** 2;
  return {
    n,
    across: Float64Array.from(w, (v) => Math.log10(Math.abs(v))),
    up: rms.map(Math.log10),
    products,
    size: Math.sqrt(size),
    loud: rms.indexOf(Math.max(...rms)),
  };
}

export function cut(l: Layer, degrees: number, share: number): Cut {
  const a = (degrees * Math.PI) / 180;
  const score = l.across.map((x, j) => Math.cos(a) * x + Math.sin(a) * l.up[j]);
  const order = Uint16Array.from({ length: l.n }, (_, j) => j).sort((i, j) => score[i] - score[j] || i - j);
  const removed = Math.floor(l.n * share + 1e-9);
  const kept = new Uint8Array(l.n).fill(1);
  for (let k = 0; k < removed; k++) kept[order[k]] = 0;
  let off = 0;
  for (let t = 0; t < l.products.length; t += l.n) {
    let lost = 0;
    for (let k = 0; k < removed; k++) lost += l.products[t + order[k]];
    off += lost * lost;
  }
  return {
    kept,
    removed,
    level: removed > 0 && removed < l.n ? (score[order[removed - 1]] + score[order[removed]]) / 2 : null,
    off: Math.sqrt(off) / l.size,
  };
}
