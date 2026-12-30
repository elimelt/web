// Two small decoders and what each of their guesses cost. One was trained
// with the causal mask, the other without. Free of the DOM, so that the tests
// and the build can run it. The weights come from decoder_lab.py export:
//
//   "DECT", 6 x uint32   V, d, L, H, T, vocabulary bytes; UTF-8 vocabulary
//   then each parameter: a matrix as int8 (rows * cols) and one float32 scale
//   per column, a vector as float32
//
// Matrices act on row vectors (x @ W), as in the NumPy code.

const BLOCK = ["ln1.g", "ln1.b", "qkv.w", "qkv.b", "proj.w", "proj.b", "ln2.g", "ln2.b", "fc.w", "fc.b", "out.w", "out.b"];

export interface Model {
  V: number;
  d: number;
  L: number;
  H: number;
  T: number;
  index: Map<string, number>;
  w: Map<string, Float64Array>;
}

function shapes(V: number, d: number, L: number, T: number): [string, number, number][] {
  const block: Record<string, [number, number]> = {
    "ln1.g": [0, d], "ln1.b": [0, d], "qkv.w": [d, 3 * d], "qkv.b": [0, 3 * d], "proj.w": [d, d], "proj.b": [0, d],
    "ln2.g": [0, d], "ln2.b": [0, d], "fc.w": [d, 4 * d], "fc.b": [0, 4 * d], "out.w": [4 * d, d], "out.b": [0, d],
  };
  const s: [string, number, number][] = [["wte", V, d], ["wpe", T, d]];
  for (let l = 0; l < L; l++) for (const n of BLOCK) s.push([`${l}.${n}`, ...block[n]]);
  s.push(["lnf.g", 0, d], ["lnf.b", 0, d]);
  return s;
}

export function decode(bytes: Uint8Array): Model {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = new TextDecoder();
  if (text.decode(bytes.subarray(0, 4)) !== "DECT") throw new Error("not a model file");
  const [V, d, L, H, T, vb] = Array.from({ length: 6 }, (_, i) => view.getUint32(4 + 4 * i, true));
  let p = 28;
  const chars = Array.from(text.decode(bytes.subarray(p, p + vb)));
  p += vb;
  const w = new Map<string, Float64Array>();
  for (const [name, rows, cols] of shapes(V, d, L, T)) {
    const a = new Float64Array(Math.max(rows, 1) * cols);
    const scales = p + rows * cols;
    for (let i = 0; i < a.length; i++) {
      const f = view.getFloat32(scales + 4 * (i % cols), true);
      a[i] = rows ? view.getInt8(p + i) * f : f;
    }
    p = scales + 4 * cols;
    w.set(name, a);
  }
  if (p !== bytes.length) throw new Error(`expected ${p} bytes, found ${bytes.length}`);
  return { V, d, L, H, T, index: new Map(chars.map((c, i) => [c, i])), w };
}

/** Layer norm of every row of X. */
function norm(X: Float64Array, d: number, g: Float64Array, b: Float64Array): Float64Array {
  const Y = new Float64Array(X.length);
  for (let r = 0; r < X.length; r += d) {
    let mean = 0;
    let v = 0;
    for (let i = 0; i < d; i++) mean += X[r + i] / d;
    for (let i = 0; i < d; i++) v += (X[r + i] - mean) ** 2 / d;
    const s = 1 / Math.sqrt(v + 1e-5);
    for (let i = 0; i < d; i++) Y[r + i] = (X[r + i] - mean) * s * g[i] + b[i];
  }
  return Y;
}

/** X @ W + b, row by row. */
function affine(X: Float64Array, d: number, W: Float64Array, b: Float64Array): Float64Array {
  const cols = b.length;
  const n = X.length / d;
  const Y = new Float64Array(n * cols);
  for (let r = 0; r < n; r++) {
    Y.set(b, r * cols);
    for (let i = 0; i < d; i++) {
      const x = X[r * d + i];
      for (let j = 0; j < cols; j++) Y[r * cols + j] += x * W[i * cols + j];
    }
  }
  return Y;
}

function softmax(s: Float64Array): Float64Array {
  const top = s.reduce((a, b) => Math.max(a, b), -Infinity);
  const e = s.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

/** Scores for the next letter after each of the letters read; a row of V per letter. */
export function forward(m: Model, ids: number[], causal: boolean): Float64Array {
  const { d, H, V, w } = m;
  const n = ids.length;
  if (n > m.T) throw new Error(`the model reads at most ${m.T} letters`);
  const dh = d / H;
  const X = new Float64Array(n * d);
  const [wte, wpe] = [w.get("wte")!, w.get("wpe")!];
  for (let t = 0; t < n; t++) for (let j = 0; j < d; j++) X[t * d + j] = wte[ids[t] * d + j] + wpe[t * d + j];
  const add = (Y: Float64Array) => Y.forEach((v, i) => (X[i] += v));
  for (let l = 0; l < m.L; l++) {
    const g = (name: string) => w.get(`${l}.${name}`)!;
    const qkv = affine(norm(X, d, g("ln1.g"), g("ln1.b")), d, g("qkv.w"), g("qkv.b"));
    const Y = new Float64Array(n * d);
    for (let h = 0; h < H; h++) {
      for (let t = 0; t < n; t++) {
        const seen = causal ? t + 1 : n;
        const s = new Float64Array(seen);
        const q = t * 3 * d + h * dh;
        for (let u = 0; u < seen; u++) {
          const k = u * 3 * d + d + h * dh;
          for (let j = 0; j < dh; j++) s[u] += (qkv[q + j] * qkv[k + j]) / Math.sqrt(dh);
        }
        softmax(s).forEach((a, u) => {
          const v = u * 3 * d + 2 * d + h * dh;
          for (let j = 0; j < dh; j++) Y[t * d + h * dh + j] += a * qkv[v + j];
        });
      }
    }
    add(affine(Y, d, g("proj.w"), g("proj.b")));
    const F = affine(norm(X, d, g("ln2.g"), g("ln2.b")), d, g("fc.w"), g("fc.b"));
    for (let i = 0; i < F.length; i++) F[i] *= 0.5 * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (F[i] + 0.044715 * F[i] ** 3)));
    add(affine(F, 4 * d, g("out.w"), g("out.b")));
  }
  const last = norm(X, d, w.get("lnf.g")!, w.get("lnf.b")!);
  const out = new Float64Array(n * V);
  for (let t = 0; t < n; t++) for (let c = 0; c < V; c++) for (let j = 0; j < d; j++) out[t * V + c] += last[t * d + j] * wte[c * d + j];
  return out;
}

/** What each guess cost, in nats: the model reads text without its last letter and guesses every letter but the first. */
export function losses(m: Model, text: string, causal: boolean): number[] {
  const ids = Array.from(text, (c) => m.index.get(c)!);
  const scores = forward(m, ids.slice(0, -1), causal);
  return ids.slice(1).map((next, t) => -Math.log(softmax(scores.slice(t * m.V, (t + 1) * m.V))[next]));
}
