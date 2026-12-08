// A small character-level decoder-only transformer, run token by token with a
// KV cache, free of the DOM so the tests and the build can use it. The weights
// come from decoder_lab.py export (content/ml/deep-learning/
// decoder-only-transformers-experiments) in this layout (little-endian):
//
//   "DECT", 6 x uint32   V, d, L, H, T, vocabulary bytes
//   UTF-8                the V characters, in index order
//   then, in KEYS order, each parameter: a matrix (rows, cols) as rows * cols
//   int8 followed by cols float32 scales (w = q * scale[col]); a vector as
//   float32.
//
// Matrices act on row vectors (x @ W), as in the NumPy reference.

export const MAGIC = "DECT";
const BLOCK = ["ln1.g", "ln1.b", "qkv.w", "qkv.b", "proj.w", "proj.b", "ln2.g", "ln2.b", "fc.w", "fc.b", "out.w", "out.b"];

export interface Model {
  V: number;
  d: number;
  L: number;
  H: number;
  T: number;
  chars: string[];
  index: Map<string, number>;
  w: Map<string, Float64Array>;
}

function shapes(V: number, d: number, L: number, T: number): [string, number, number][] {
  const s: [string, number, number][] = [
    ["wte", V, d],
    ["wpe", T, d],
  ];
  const block: Record<string, [number, number]> = {
    "ln1.g": [0, d], "ln1.b": [0, d], "qkv.w": [d, 3 * d], "qkv.b": [0, 3 * d], "proj.w": [d, d], "proj.b": [0, d],
    "ln2.g": [0, d], "ln2.b": [0, d], "fc.w": [d, 4 * d], "fc.b": [0, 4 * d], "out.w": [4 * d, d], "out.b": [0, d],
  };
  for (let l = 0; l < L; l++) for (const n of BLOCK) s.push([`${l}.${n}`, ...block[n]]);
  s.push(["lnf.g", 0, d], ["lnf.b", 0, d]);
  return s;
}

export function decode(bytes: Uint8Array): Model {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (new TextDecoder().decode(bytes.subarray(0, 4)) !== MAGIC) throw new Error("not a DECT file");
  const h = (i: number) => view.getUint32(4 + 4 * i, true);
  const [V, d, L, H, T, vb] = [h(0), h(1), h(2), h(3), h(4), h(5)];
  let p = 28;
  const chars = Array.from(new TextDecoder().decode(bytes.subarray(p, p + vb)));
  p += vb;
  if (chars.length !== V) throw new Error(`expected ${V} characters, found ${chars.length}`);
  const w = new Map<string, Float64Array>();
  for (const [name, rows, cols] of shapes(V, d, L, T)) {
    if (rows === 0) {
      const a = new Float64Array(cols);
      for (let j = 0; j < cols; j++) a[j] = view.getFloat32(p + 4 * j, true);
      p += 4 * cols;
      w.set(name, a);
    } else {
      const a = new Float64Array(rows * cols);
      const sp = p + rows * cols;
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) a[i * cols + j] = view.getInt8(p + i * cols + j) * view.getFloat32(sp + 4 * j, true);
      }
      p = sp + 4 * cols;
      w.set(name, a);
    }
  }
  if (p !== bytes.length) throw new Error(`expected ${p} bytes, found ${bytes.length}`);
  return { V, d, L, H, T, chars, index: new Map(chars.map((c, i) => [c, i])), w };
}

const C_GELU = Math.sqrt(2 / Math.PI);
const EPS = 1e-5;

function layerNorm(x: Float64Array, g: Float64Array, b: Float64Array): Float64Array {
  const n = x.length;
  let mu = 0;
  for (let i = 0; i < n; i++) mu += x[i];
  mu /= n;
  let v = 0;
  for (let i = 0; i < n; i++) v += (x[i] - mu) ** 2;
  const r = 1 / Math.sqrt(v / n + EPS);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = (x[i] - mu) * r * g[i] + b[i];
  return y;
}

/** y = x @ W + b for W of shape (x.length, b.length). */
function affine(x: Float64Array, W: Float64Array, b: Float64Array | null, cols: number): Float64Array {
  const y = b ? Float64Array.from(b) : new Float64Array(cols);
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    if (xi === 0) continue;
    const o = i * cols;
    for (let j = 0; j < cols; j++) y[j] += xi * W[o + j];
  }
  return y;
}

export function softmax(s: ArrayLike<number>): Float64Array {
  let m = -Infinity;
  for (let i = 0; i < s.length; i++) m = Math.max(m, s[i]);
  const e = new Float64Array(s.length);
  let z = 0;
  for (let i = 0; i < s.length; i++) z += e[i] = Math.exp(s[i] - m);
  for (let i = 0; i < s.length; i++) e[i] /= z;
  return e;
}

export interface StepOut {
  logits: Float64Array;
  /** Per layer, H rows of t + 1 attention weights, head-major. */
  rows: Float64Array[];
}

/**
 * Decodes one token at a time. Each layer keeps its keys and values in a
 * cache of T rows per head; step(tok) writes row t and reads rows 0..t.
 */
export class KvDecoder {
  readonly K: Float64Array[];
  readonly Vc: Float64Array[];
  t = 0;
  /** Key/value rows written so far, per layer and head. */
  written = 0;

  constructor(readonly m: Model) {
    this.K = Array.from({ length: m.L }, () => new Float64Array(m.T * m.d));
    this.Vc = Array.from({ length: m.L }, () => new Float64Array(m.T * m.d));
  }

  step(tok: number): StepOut {
    const { m, t } = this;
    const { d, H, w } = m;
    if (t >= m.T) throw new Error(`context is limited to ${m.T} positions`);
    const dh = d / H;
    const scale = 1 / Math.sqrt(dh);
    const wte = w.get("wte")!;
    const wpe = w.get("wpe")!;
    let x = new Float64Array(d);
    for (let j = 0; j < d; j++) x[j] = wte[tok * d + j] + wpe[t * d + j];
    const rows: Float64Array[] = [];
    for (let l = 0; l < m.L; l++) {
      const g = (n: string) => w.get(`${l}.${n}`)!;
      const a = layerNorm(x, g("ln1.g"), g("ln1.b"));
      const qkv = affine(a, g("qkv.w"), g("qkv.b"), 3 * d);
      const K = this.K[l];
      const Vc = this.Vc[l];
      // Row t is the only one computed; rows 0..t-1 are read from the cache.
      for (let j = 0; j < d; j++) {
        K[t * d + j] = qkv[d + j];
        Vc[t * d + j] = qkv[2 * d + j];
      }
      const y = new Float64Array(d);
      const A = new Float64Array(H * (t + 1));
      for (let hh = 0; hh < H; hh++) {
        const o = hh * dh;
        const s = new Float64Array(t + 1);
        for (let u = 0; u <= t; u++) {
          let dot = 0;
          for (let j = 0; j < dh; j++) dot += qkv[o + j] * K[u * d + o + j];
          s[u] = dot * scale;
        }
        const p = softmax(s);
        A.set(p, hh * (t + 1));
        for (let u = 0; u <= t; u++) for (let j = 0; j < dh; j++) y[o + j] += p[u] * Vc[u * d + o + j];
      }
      rows.push(A);
      const pr = affine(y, g("proj.w"), g("proj.b"), d);
      x = x.map((v, j) => v + pr[j]);
      const mm = layerNorm(x, g("ln2.g"), g("ln2.b"));
      const f = affine(mm, g("fc.w"), g("fc.b"), 4 * d);
      for (let j = 0; j < f.length; j++) {
        const v = f[j];
        f[j] = 0.5 * v * (1 + Math.tanh(C_GELU * (v + 0.044715 * v * v * v)));
      }
      const o2 = affine(f, g("out.w"), g("out.b"), d);
      x = x.map((v, j) => v + o2[j]);
    }
    const hf = layerNorm(x, w.get("lnf.g")!, w.get("lnf.b")!);
    const logits = new Float64Array(m.V);
    for (let c = 0; c < m.V; c++) {
      let s = 0;
      for (let j = 0; j < d; j++) s += hf[j] * wte[c * d + j];
      logits[c] = s;
    }
    this.t += 1;
    this.written += 1;
    return { logits, rows };
  }
}

/**
 * The same model without a cache, in the form used for training: every
 * position's queries, keys and values at once, an n x n score matrix per head
 * with the causal mask applied as -Infinity above the diagonal, and logits for
 * every position. The cached logits are compared with these.
 */
export function fullForward(m: Model, ids: number[]): { logits: Float64Array[]; maps: Float64Array[][][] } {
  const { d, H, w } = m;
  const n = ids.length;
  const dh = d / H;
  const scale = 1 / Math.sqrt(dh);
  const wte = w.get("wte")!;
  const wpe = w.get("wpe")!;
  let X = ids.map((tok, t) => Float64Array.from({ length: d }, (_, j) => wte[tok * d + j] + wpe[t * d + j]));
  const maps: Float64Array[][][] = [];
  for (let l = 0; l < m.L; l++) {
    const g = (name: string) => w.get(`${l}.${name}`)!;
    const qkv = X.map((x) => affine(layerNorm(x, g("ln1.g"), g("ln1.b")), g("qkv.w"), g("qkv.b"), 3 * d));
    const Y = X.map(() => new Float64Array(d));
    const lmaps: Float64Array[][] = [];
    for (let hh = 0; hh < H; hh++) {
      const o = hh * dh;
      const hmap: Float64Array[] = [];
      for (let t = 0; t < n; t++) {
        const s = new Float64Array(n);
        for (let u = 0; u < n; u++) {
          if (u > t) {
            s[u] = -Infinity; // the causal mask
            continue;
          }
          let dot = 0;
          for (let j = 0; j < dh; j++) dot += qkv[t][o + j] * qkv[u][d + o + j];
          s[u] = dot * scale;
        }
        const p = softmax(s);
        hmap.push(p);
        for (let u = 0; u < n; u++) for (let j = 0; j < dh; j++) Y[t][o + j] += p[u] * qkv[u][2 * d + o + j];
      }
      lmaps.push(hmap);
    }
    maps.push(lmaps);
    X = X.map((x, t) => {
      const pr = affine(Y[t], g("proj.w"), g("proj.b"), d);
      const h1 = x.map((v, j) => v + pr[j]);
      const f = affine(layerNorm(h1, g("ln2.g"), g("ln2.b")), g("fc.w"), g("fc.b"), 4 * d);
      for (let j = 0; j < f.length; j++) {
        const v = f[j];
        f[j] = 0.5 * v * (1 + Math.tanh(C_GELU * (v + 0.044715 * v * v * v)));
      }
      const o2 = affine(f, g("out.w"), g("out.b"), d);
      return h1.map((v, j) => v + o2[j]);
    });
  }
  const logits = X.map((x) => {
    const hf = layerNorm(x, w.get("lnf.g")!, w.get("lnf.b")!);
    return Float64Array.from({ length: m.V }, (_, c) => {
      let s = 0;
      for (let j = 0; j < d; j++) s += hf[j] * wte[c * d + j];
      return s;
    });
  });
  return { logits, maps };
}

export const argmax = (a: ArrayLike<number>): number => {
  let k = 0;
  for (let i = 1; i < a.length; i++) if (a[i] > a[k]) k = i;
  return k;
};

export interface Run {
  /** Prompt ids followed by the generated ids that were fed back in. */
  ids: number[];
  P: number;
  /** Decode steps after the prefill. */
  G: number;
  /** The last step's choice, predicted but not yet processed. */
  next: number;
  /** rows[l][h][t]: attention of position t over positions 0..t. */
  rows: Float64Array[][][];
  /** The three most probable next characters after each position, [id, p]. */
  top: [number, number][][];
}

/** Prefill the prompt, then G greedy decode steps, each feeding back the last choice. */
export function generate(m: Model, prompt: number[], G: number): Run {
  if (prompt.length < 1) throw new Error("empty prompt");
  if (prompt.length + G > m.T) throw new Error(`prompt and generation exceed ${m.T} positions`);
  const dec = new KvDecoder(m);
  const outs: StepOut[] = prompt.map((t) => dec.step(t));
  const ids = [...prompt];
  for (let k = 0; k < G; k++) {
    const c = argmax(outs[outs.length - 1].logits);
    ids.push(c);
    outs.push(dec.step(c));
  }
  const next = argmax(outs[outs.length - 1].logits);
  const rows = Array.from({ length: m.L }, (_, l) =>
    Array.from({ length: m.H }, (_, h) => outs.map((o, t) => o.rows[l].slice(h * (t + 1), (h + 1) * (t + 1)))),
  );
  const top = outs.map((o) => {
    const p = softmax(o.logits);
    const order = Array.from(p.keys()).sort((a, b) => p[b] - p[a] || a - b);
    return order.slice(0, 3).map((i) => [i, p[i]] as [number, number]);
  });
  return { ids, P: prompt.length, G, next, rows, top };
}

/** Largest |difference| between cached and recomputed logits over every position. */
export function cacheError(m: Model, ids: number[]): number {
  const dec = new KvDecoder(m);
  const cached = ids.map((t) => dec.step(t).logits);
  const full = fullForward(m, ids).logits;
  let worst = 0;
  cached.forEach((c, i) => c.forEach((v, j) => (worst = Math.max(worst, Math.abs(v - full[i][j])))));
  return worst;
}

/** The step (0 = prefill, k = decode step k) at which position t's key/value row is written. */
export const stepOf = (P: number, t: number): number => Math.max(0, t - P + 1);

/**
 * Key/value rows computed per layer and head by the end of step k, with the
 * cache (each position once) and without it (every step recomputes its whole
 * prefix, prefill included).
 */
export function rowCounts(P: number, k: number): { cached: number; recompute: number } {
  let recompute = P;
  for (let j = 1; j <= k; j++) recompute += P + j;
  return { cached: P + k, recompute };
}

/** Maps a typed prompt onto the vocabulary, dropping characters it lacks. */
export function encode(m: Pick<Model, "index">, text: string): { ids: number[]; dropped: string[] } {
  const ids: number[] = [];
  const dropped: string[] = [];
  for (const c of Array.from(text)) {
    const i = m.index.get(c);
    if (i === undefined) dropped.push(c);
    else ids.push(i);
  }
  return { ids, dropped };
}
