// The gradient check, run for real: a 64-64-10 ReLU network on eight digits,
// its backward pass with or without one planted mistake, and two forward
// passes for every one of the 4,810 weights. The weights and images come from
// the experiments folder (check.py), and the test compares this code with the
// NumPy version there.

export type Mistake = "none" | "mask" | "axis" | "transpose" | "frozen" | "random" | "extra" | "sum" | "sign";
export type Name = "W2" | "b2" | "W1" | "b1";

/** Rows are units, columns what feeds them. */
export const SHAPE: Record<Name, [number, number]> = { W2: [10, 64], b2: [10, 1], W1: [64, 64], b1: [64, 1] };
/** The order the backward pass fills them. */
export const NAMES: Name[] = ["W2", "b2", "W1", "b1"];

type Floats = Float64Array | Float32Array;
type Params = Record<Name, Floats>;

export interface Net {
  p: Params;
  X: Floats;
  y: number[];
}
export interface NetJson {
  W1: string;
  W2: string;
  X: string;
  y: number[];
}

const decode = (b64: string): Float32Array => {
  const s = atob(b64);
  const bytes = Uint8Array.from(s, (c) => c.charCodeAt(0));
  return new Float32Array(bytes.buffer);
};

/** The network in 64-bit or 32-bit numbers. The values are the same: all fit in 32 bits. */
export function load(json: NetJson, single = false): Net {
  const as = (a: Float32Array | number): Floats => (typeof a === "number" ? (single ? new Float32Array(a) : new Float64Array(a)) : single ? a : Float64Array.from(a));
  return { p: { W1: as(decode(json.W1)), b1: as(64), W2: as(decode(json.W2)), b2: as(10) }, X: as(decode(json.X)), y: json.y };
}

const IN = 64;
const HID = 64;
const OUT = 10;

interface Pass {
  z1: Floats;
  a1: Floats;
  /** log-probabilities */
  logp: Floats;
  loss: number;
}

/** Scratch space, so that 9,620 forward passes allocate nothing. */
const room = (single: boolean) => {
  const make = (k: number): Floats => (single ? new Float32Array(k) : new Float64Array(k));
  return { z1: make(8 * HID), a1: make(8 * HID), logp: make(8 * OUT), acc: make(1) };
};
const rooms = { double: room(false), single: room(true) };

/** One forward pass on at most eight images. With 32-bit arrays every number it stores is rounded to 32 bits. */
export function forward({ p, X, y }: Net): Pass {
  const n = y.length;
  const { z1, a1, logp, acc } = X instanceof Float32Array ? rooms.single : rooms.double;
  const { W1, b1, W2, b2 } = p;
  acc[0] = 0;
  for (let e = 0; e < n; e++) {
    const x0 = e * IN;
    const h0 = e * HID;
    const o0 = e * OUT;
    for (let j = 0; j < HID; j++) {
      let s = b1[j];
      const w0 = j * IN;
      for (let i = 0; i < IN; i++) s += W1[w0 + i] * X[x0 + i];
      z1[h0 + j] = s;
      a1[h0 + j] = s > 0 ? s : 0;
    }
    let top = -Infinity;
    for (let k = 0; k < OUT; k++) {
      let s = b2[k];
      const w0 = k * HID;
      for (let j = 0; j < HID; j++) s += W2[w0 + j] * a1[h0 + j];
      logp[o0 + k] = s;
      if (s > top) top = s;
    }
    let total = 0;
    for (let k = 0; k < OUT; k++) total += Math.exp(logp[o0 + k] - top);
    const log = top + Math.log(total);
    for (let k = 0; k < OUT; k++) logp[o0 + k] -= log;
    acc[0] -= logp[o0 + y[e]];
  }
  acc[0] /= n;
  return { z1, a1, logp, loss: acc[0] };
}

/** Fixed numbers in place of W2 on the way back, about its size. */
export const RANDOM = (() => {
  let s = 7;
  const u = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  return Float64Array.from({ length: OUT * HID }, () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()) * Math.sqrt(2 / HID));
})();

/** backward() of network.py with the mask in place, and then with one mistake. */
export function backward(net: Net, mistake: Mistake): Params {
  const { X, y, p } = net;
  const { z1, a1, logp } = forward(net);
  const n = y.length;
  const back = mistake === "random" ? RANDOM : p.W2;
  const g: Params = { W1: new Float64Array(HID * IN), b1: new Float64Array(HID), W2: new Float64Array(OUT * HID), b2: new Float64Array(OUT) };
  for (let e = 0; e < n; e++) {
    const d2 = Float64Array.from({ length: OUT }, (_, k) => {
      const q = Math.exp(logp[e * OUT + k]);
      const d = q - (k === y[e] ? 1 : 0);
      return (mistake === "extra" ? d * q * (1 - q) : d) / (mistake === "sum" ? 1 : n);
    });
    for (let k = 0; k < OUT; k++) {
      g.b2[k] += d2[k];
      for (let j = 0; j < HID; j++) g.W2[k * HID + j] += d2[k] * a1[e * HID + j];
    }
    for (let j = 0; j < HID; j++) {
      let d1 = 0;
      for (let k = 0; k < OUT; k++) d1 += d2[k] * back[k * HID + j];
      if (mistake !== "mask" && z1[e * HID + j] <= 0) d1 = 0;
      if (mistake === "sign") d1 = -d1;
      if (mistake === "frozen") d1 = 0;
      g.b1[j] += d1;
      // Transposed, W1 still has the right shape, because there are 64 inputs and 64 units.
      for (let i = 0; i < IN; i++) g.W1[mistake === "transpose" ? i * IN + j : j * IN + i] += d1 * X[e * IN + i];
    }
  }
  if (mistake === "axis") g.b1.fill(Array.from(g.b1).reduce((s, v) => s + v, 0));
  return g;
}

/** 0 both sides are zero, 1 they agree, 2 they differ. */
export type Mark = 0 | 1 | 2;
export type Marks = Record<Name, Uint8Array>;
export const H = 1e-5;

export function mark(a: number, n: number): Mark {
  const size = Math.max(Math.abs(a), Math.abs(n));
  if (size < 1e-9) return 0;
  return Math.abs(a - n) > 1e-4 * size + 1e-9 ? 2 : 1;
}

export const blank = (): Marks => ({ W2: new Uint8Array(640), b2: new Uint8Array(10), W1: new Uint8Array(4096), b1: new Uint8Array(64) });

/** Checks every weight and yields after each row, so the page can draw in between. */
export function* check(net: Net, mistake: Mistake, marks: Marks): Generator<void> {
  const g = backward(net, mistake);
  for (const name of NAMES) {
    const a = net.p[name];
    const [rows, cols] = SHAPE[name];
    for (let row = 0; row < rows; row++) {
      for (let i = row * cols; i < (row + 1) * cols; i++) {
        const keep = a[i];
        a[i] = keep + H;
        const up = forward(net).loss;
        a[i] = keep - H;
        const down = forward(net).loss;
        a[i] = keep;
        marks[name][i] = mark(g[name][i], (up - down) / (2 * H));
      }
      yield;
    }
  }
}

export function checkAll(net: Net, mistake: Mistake): Marks {
  const m = blank();
  for (const _ of check(net, mistake, m));
  return m;
}

export const wrong = (m: Marks): Record<Name, number> => Object.fromEntries(NAMES.map((n) => [n, m[n].reduce((s, v) => s + (v === 2 ? 1 : 0), 0)])) as Record<Name, number>;
