// One output of a real layer: 768 weights w and the usual size of each one's
// input. A weight's score is
//   cos(a) log|w| + sin(a) log(size of its input)
// and the lower half is removed. How far the output is then off was measured
// over 8,256 tokens for every whole degree; tilt_data.py has the method.

export interface TiltData {
  w_bf16: string;
  rms_f16: string;
  /** off[degrees], as a share of the output's own size */
  off: number[];
}

export interface Layer {
  n: number;
  /** log10 of |w| and of the input's usual size */
  across: Float64Array;
  up: Float64Array;
  off: number[];
}

export interface Cut {
  kept: Uint8Array;
  /** The cut is the line cos(a) across + sin(a) up = level. */
  level: number;
  off: number;
}

const words = (b64: string): Uint16Array => {
  const s = atob(b64);
  const out = new Uint16Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8);
  return out;
};

const half = (h: number): number => {
  const e = (h >> 10) & 31;
  const f = h & 1023;
  return (h & 0x8000 ? -1 : 1) * (e === 0 ? f * 2 ** -24 : (1 + f / 1024) * 2 ** (e - 15));
};

const bfloat = (codes: Uint16Array): Float32Array => new Float32Array(Uint32Array.from(codes, (v) => v << 16).buffer);

export function load(d: TiltData): Layer {
  const w = bfloat(words(d.w_bf16));
  return {
    n: w.length,
    across: Float64Array.from(w, (v) => Math.log10(Math.abs(v))),
    up: Float64Array.from(words(d.rms_f16), (v) => Math.log10(half(v))),
    off: d.off,
  };
}

export function cut(l: Layer, degrees: number): Cut {
  const a = (degrees * Math.PI) / 180;
  const score = l.across.map((x, j) => Math.cos(a) * x + Math.sin(a) * l.up[j]);
  const order = Uint16Array.from({ length: l.n }, (_, j) => j).sort((i, j) => score[i] - score[j] || i - j);
  const removed = l.n / 2;
  const kept = new Uint8Array(l.n).fill(1);
  for (let k = 0; k < removed; k++) kept[order[k]] = 0;
  return { kept, level: (score[order[removed - 1]] + score[order[removed]]) / 2, off: l.off[degrees] };
}
