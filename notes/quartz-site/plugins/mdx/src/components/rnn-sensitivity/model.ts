// The trained character-level vanilla RNN and LSTM of the RNN note, run
// forward and backpropagated through time in the browser, free of the DOM.
//
// The cells are rnn_lab.py's (content/ml/deep-learning/recurrent-neural-
// networks-experiments): one-hot input, so W_x is a lookup; a linear readout
// and a softmax.
//
//   vanilla  h_t = tanh(W_x[x_t] + h_{t-1} U + b)
//   LSTM     [i f o g] = [s s s tanh](W_x[x_t] + h_{t-1} U + b)
//            c_t = f c_{t-1} + i g,   h_t = o tanh(c_t)
//
// sensitivity() is rnn_lab.reach() for one text: the norm of the gradient of
// the loss at the endpoint with respect to the state after each earlier
// character, divided by its norm at the endpoint. For the LSTM the state is
// (h_t, c_t), both treated as independent variables, as in rnn_lab.py.

export type Arch = "vanilla" | "lstm";

export interface Net {
  arch: Arch;
  H: number;
  V: number;
  G: number;
  Wx: Float64Array; // V x G*H
  U: Float64Array; // H x G*H
  b: Float64Array; // G*H
  Wy: Float64Array; // H x V
  by: Float64Array; // V
}

export interface Models {
  chars: string;
  vanilla: Net;
  lstm: Net;
}

/** IEEE half to double. */
function half(bits: number): number {
  const s = bits & 0x8000 ? -1 : 1;
  const e = (bits >> 10) & 0x1f;
  const f = bits & 0x3ff;
  if (e === 0) return s * f * 2 ** -24;
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * 2 ** (e - 15);
}

/** Reads figure/weights.bin (already gunzipped): "RNNS", a uint32 header length, a JSON header, float16 data. */
export function decode(bytes: Uint8Array): Models {
  const magic = String.fromCharCode(...bytes.subarray(0, 4));
  if (magic !== "RNNS") throw new Error("not an RNNS weights file");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const hlen = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hlen))) as {
    chars: string;
    models: Array<{ arch: Arch; hidden: number; tensors: Array<{ name: string; shape: number[]; offset: number }> }>;
  };
  const base = 8 + hlen;
  const out: Partial<Models> = { chars: header.chars };
  for (const m of header.models) {
    const t: Record<string, Float64Array> = {};
    for (const x of m.tensors) {
      const n = x.shape.reduce((a, b) => a * b, 1);
      const a = new Float64Array(n);
      for (let i = 0; i < n; i++) a[i] = half(view.getUint16(base + 2 * (x.offset + i), true));
      t[x.name] = a;
    }
    const V = header.chars.length;
    const G = m.arch === "lstm" ? 4 : 1;
    out[m.arch] = { arch: m.arch, H: m.hidden, V, G, Wx: t.Wx, U: t.U, b: t.b, Wy: t.Wy, by: t.by };
  }
  return out as Models;
}

const sigmoid = (x: number): number => 0.5 * (1 + Math.tanh(0.5 * x));

interface Step {
  hPrev: Float64Array;
  cPrev: Float64Array | null;
  h: Float64Array;
  /** LSTM gate activations [i f o g] and tanh(c), or null for vanilla. */
  gates: Float64Array | null;
  tc: Float64Array | null;
}

/** Runs the cell over ids from a zero state; returns every step's cache. */
export function forward(net: Net, ids: number[]): Step[] {
  const { H, G, Wx, U, b } = net;
  const GH = G * H;
  let h: Float64Array = new Float64Array(H);
  let c: Float64Array | null = net.arch === "lstm" ? new Float64Array(H) : null;
  const steps: Step[] = [];
  const z = new Float64Array(GH);
  for (const x of ids) {
    for (let j = 0; j < GH; j++) z[j] = Wx[x * GH + j] + b[j];
    for (let k = 0; k < H; k++) {
      const hk = h[k];
      if (hk === 0) continue;
      const row = k * GH;
      for (let j = 0; j < GH; j++) z[j] += hk * U[row + j];
    }
    const hn = new Float64Array(H);
    if (net.arch === "vanilla") {
      for (let j = 0; j < H; j++) hn[j] = Math.tanh(z[j]);
      steps.push({ hPrev: h, cPrev: null, h: hn, gates: null, tc: null });
    } else {
      const gates = new Float64Array(GH);
      const cn = new Float64Array(H);
      const tc = new Float64Array(H);
      for (let j = 0; j < H; j++) {
        const i = sigmoid(z[j]);
        const f = sigmoid(z[H + j]);
        const o = sigmoid(z[2 * H + j]);
        const g = Math.tanh(z[3 * H + j]);
        gates[j] = i;
        gates[H + j] = f;
        gates[2 * H + j] = o;
        gates[3 * H + j] = g;
        cn[j] = f * c![j] + i * g;
        tc[j] = Math.tanh(cn[j]);
        hn[j] = o * tc[j];
      }
      steps.push({ hPrev: h, cPrev: c, h: hn, gates, tc });
      c = cn;
    }
    h = hn;
  }
  return steps;
}

/** Logits of the next character after a state h. */
export function logits(net: Net, h: Float64Array): Float64Array {
  const { H, V, Wy, by } = net;
  const out = Float64Array.from(by);
  for (let k = 0; k < H; k++) {
    const hk = h[k];
    for (let v = 0; v < V; v++) out[v] += hk * Wy[k * V + v];
  }
  return out;
}

export function softmax(l: Float64Array): Float64Array {
  let m = -Infinity;
  for (const v of l) m = Math.max(m, v);
  const e = l.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

export interface Sensitivity {
  /** ratio[t] = ||dL/ds_t|| / ||dL/ds_end|| for t = 0..end. */
  ratio: number[];
  logits: Float64Array;
  probs: Float64Array;
  /** The character index whose cross-entropy L is. */
  target: number;
}

/**
 * Backpropagates the cross-entropy of `target` (default: the model's top
 * prediction) after position `end` through time, and returns the state
 * gradient norms relative to the endpoint's.
 */
export function sensitivity(net: Net, ids: number[], end: number, target?: number, steps?: Step[]): Sensitivity {
  const run = steps ?? forward(net, ids.slice(0, end + 1));
  const { H, G, V, U, Wy } = net;
  const GH = G * H;
  const lg = logits(net, run[end].h);
  const p = softmax(lg);
  let y = target ?? 0;
  if (target === undefined) for (let v = 1; v < V; v++) if (lg[v] > lg[y]) y = v;
  // dL/dlogits = p - onehot(y), then into h through Wy.
  let dh = new Float64Array(H);
  for (let k = 0; k < H; k++) {
    let s = 0;
    for (let v = 0; v < V; v++) s += Wy[k * V + v] * (p[v] - (v === y ? 1 : 0));
    dh[k] = s;
  }
  let dc = new Float64Array(H);
  const norms = new Array<number>(end + 1).fill(0);
  const da = new Float64Array(GH);
  for (let t = end; t >= 0; t--) {
    let n2 = 0;
    for (let k = 0; k < H; k++) n2 += dh[k] * dh[k];
    if (net.arch === "lstm") for (let k = 0; k < H; k++) n2 += dc[k] * dc[k];
    norms[t] = Math.sqrt(n2);
    if (t === 0) break;
    const st = run[t];
    if (net.arch === "vanilla") {
      for (let j = 0; j < H; j++) da[j] = dh[j] * (1 - st.h[j] * st.h[j]);
    } else {
      const gt = st.gates!;
      const tc = st.tc!;
      const cp = st.cPrev!;
      const dcPrev = new Float64Array(H);
      for (let j = 0; j < H; j++) {
        const i = gt[j];
        const f = gt[H + j];
        const o = gt[2 * H + j];
        const g = gt[3 * H + j];
        const dO = dh[j] * tc[j];
        const dcc = dc[j] + dh[j] * o * (1 - tc[j] * tc[j]);
        da[j] = dcc * g * i * (1 - i);
        da[H + j] = dcc * cp[j] * f * (1 - f);
        da[2 * H + j] = dO * o * (1 - o);
        da[3 * H + j] = dcc * i * (1 - g * g);
        dcPrev[j] = dcc * f;
      }
      dc = dcPrev;
    }
    const next = new Float64Array(H);
    for (let k = 0; k < H; k++) {
      const row = k * GH;
      let s = 0;
      for (let j = 0; j < GH; j++) s += da[j] * U[row + j];
      next[k] = s;
    }
    dh = next;
  }
  const top = norms[end] || 1;
  return { ratio: norms.map((v) => v / top), logits: lg, probs: p, target: y };
}

/** The text as character indices, with characters outside the vocabulary dropped. */
export function encode(chars: string, text: string): { ids: number[]; kept: string; dropped: number } {
  const ids: number[] = [];
  let kept = "";
  let dropped = 0;
  for (const ch of text) {
    const i = chars.indexOf(ch);
    if (i < 0) dropped++;
    else {
      ids.push(i);
      kept += ch;
    }
  }
  return { ids, kept, dropped };
}

/** First distance back (in characters) at which the ratio falls below `level`, or null. */
export function reachBelow(ratio: number[], end: number, level: number): number | null {
  for (let k = 0; k <= end; k++) if (ratio[end - k] < level) return k;
  return null;
}

/** The loss at the endpoint as a function of an initial-state perturbation; for finite-difference tests. */
export function lossFrom(net: Net, ids: number[], end: number, target: number, from: number, dh: Float64Array, dc: Float64Array | null): number {
  // Re-run from step `from` with the state after `from` replaced by state + (dh, dc).
  const run = forward(net, ids.slice(0, from + 1));
  let h = Float64Array.from(run[from].h, (v, k) => v + dh[k]);
  let c: Float64Array | null = null;
  if (net.arch === "lstm") {
    // Recover c after `from` by replaying: c_t = f c_{t-1} + i g.
    let cc = new Float64Array(net.H);
    for (const s of run) {
      const H = net.H;
      const next = new Float64Array(H);
      for (let j = 0; j < H; j++) next[j] = s.gates![H + j] * cc[j] + s.gates![j] * s.gates![3 * H + j];
      cc = next;
    }
    c = cc.map((v, k) => v + (dc ? dc[k] : 0));
  }
  const { H, G, Wx, U, b } = net;
  const GH = G * H;
  const z = new Float64Array(GH);
  for (let t = from + 1; t <= end; t++) {
    const x = ids[t];
    for (let j = 0; j < GH; j++) z[j] = Wx[x * GH + j] + b[j];
    for (let k = 0; k < H; k++) for (let j = 0; j < GH; j++) z[j] += h[k] * U[k * GH + j];
    const hn = new Float64Array(H);
    if (net.arch === "vanilla") for (let j = 0; j < H; j++) hn[j] = Math.tanh(z[j]);
    else {
      const cn = new Float64Array(H);
      for (let j = 0; j < H; j++) {
        cn[j] = sigmoid(z[H + j]) * c![j] + sigmoid(z[j]) * Math.tanh(z[3 * H + j]);
        hn[j] = sigmoid(z[2 * H + j]) * Math.tanh(cn[j]);
      }
      c = cn;
    }
    h = hn;
  }
  const p = softmax(logits(net, h));
  return -Math.log(p[target]);
}
