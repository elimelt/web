// A small character-level encoder-decoder transformer that rewrites a date
// ("8. Dezember 2026") as ISO 8601 ("2026-12-08"), with source letters that can
// be covered: hidden from the decoder's cross-attention, though the encoder
// still reads them. Free of the DOM. The weights come from xattn_lab.py export
// (content/ml/deep-learning/encoder-decoder-transformers-experiments) in this
// layout (little-endian):
//
//   "XATT", 8 x uint32   V, d, H, ff, encoder layers, decoder layers,
//                        longest source, vocabulary bytes
//   UTF-8                characters 3..V-1 joined by NUL (0, 1, 2 are
//                        padding, start and end)
//   then, in KEYS order, each parameter: a matrix (rows, cols) as rows * cols
//   int8 followed by cols float32 scales (w = q * scale[col]); a vector as
//   float32.
//
// The model is post-norm, as in Vaswani et al. (2017): every sublayer is
// x = LayerNorm(x + Sublayer(x)). Matrices act on row vectors (x @ W).

export const MAGIC = "XATT";
export const PAD = 0;
export const BOS = 1;
export const EOS = 2;
/** Ten ISO characters, then the end token. */
export const TGT_LEN = 11;

export interface Model {
  V: number;
  d: number;
  H: number;
  ff: number;
  enc: number;
  dec: number;
  maxSrc: number;
  /** Index 0, 1, 2 are the padding, start and end tokens. */
  chars: string[];
  index: Map<string, number>;
  w: Map<string, Float64Array>;
}

const ATTN = ["wq", "bq", "wk", "bk", "wv", "bv", "wo", "bo"];

function shapes(m: Pick<Model, "V" | "d" | "ff" | "enc" | "dec">): [string, number, number][] {
  const { V, d, ff } = m;
  const s: [string, number, number][] = [["emb", V, d]];
  const attn = (p: string) => ATTN.forEach((k) => s.push([`${p}.${k}`, k[0] === "w" ? d : 0, d]));
  const ln = (p: string) => s.push([`${p}.g`, 0, d], [`${p}.b`, 0, d]);
  const ffn = (p: string) => s.push([`${p}.w1`, d, ff], [`${p}.b1`, 0, ff], [`${p}.w2`, ff, d], [`${p}.b2`, 0, d]);
  for (let l = 0; l < m.enc; l++) {
    attn(`e${l}.sa`);
    ln(`e${l}.ln1`);
    ffn(`e${l}.ff`);
    ln(`e${l}.ln2`);
  }
  for (let l = 0; l < m.dec; l++) {
    attn(`d${l}.sa`);
    ln(`d${l}.ln1`);
    attn(`d${l}.ca`);
    ln(`d${l}.ln2`);
    ffn(`d${l}.ff`);
    ln(`d${l}.ln3`);
  }
  return s;
}

export function decode(bytes: Uint8Array): Model {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (new TextDecoder().decode(bytes.subarray(0, 4)) !== MAGIC) throw new Error("not an XATT file");
  const h = (i: number) => view.getUint32(4 + 4 * i, true);
  const [V, d, H, ff, enc, dec, maxSrc, vb] = [h(0), h(1), h(2), h(3), h(4), h(5), h(6), h(7)];
  let p = 36;
  const chars = ["", "", "", ...new TextDecoder().decode(bytes.subarray(p, p + vb)).split("\0")];
  p += vb;
  if (chars.length !== V) throw new Error(`expected ${V} tokens, found ${chars.length}`);
  const w = new Map<string, Float64Array>();
  for (const [name, rows, cols] of shapes({ V, d, ff, enc, dec })) {
    const a = new Float64Array(rows === 0 ? cols : rows * cols);
    if (rows === 0) {
      for (let j = 0; j < cols; j++) a[j] = view.getFloat32(p + 4 * j, true);
      p += 4 * cols;
    } else {
      const sp = p + rows * cols;
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) a[i * cols + j] = view.getInt8(p + i * cols + j) * view.getFloat32(sp + 4 * j, true);
      }
      p = sp + 4 * cols;
    }
    w.set(name, a);
  }
  if (p !== bytes.length) throw new Error(`expected ${p} bytes, found ${bytes.length}`);
  const index = new Map<string, number>();
  chars.forEach((c, i) => i > 2 && index.set(c, i));
  return { V, d, H, ff, enc, dec, maxSrc, chars, index, w };
}

/** Source ids of the characters in the vocabulary, and the characters dropped. */
export function encode(m: Model, text: string): { ids: number[]; dropped: string[] } {
  const ids: number[] = [];
  const dropped: string[] = [];
  for (const c of Array.from(text).slice(0, m.maxSrc)) {
    const i = m.index.get(c);
    if (i === undefined) dropped.push(c);
    else ids.push(i);
  }
  return { ids, dropped };
}

/** Sinusoidal position encoding of Vaswani et al., row pos. */
export function position(pos: number, d: number): Float64Array {
  const pe = new Float64Array(d);
  for (let i = 0; i < d; i += 2) {
    const ang = pos / Math.pow(10000, i / d);
    pe[i] = Math.sin(ang);
    if (i + 1 < d) pe[i + 1] = Math.cos(ang);
  }
  return pe;
}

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
function affine(x: Float64Array, W: Float64Array, b: Float64Array, cols: number): Float64Array {
  const y = Float64Array.from(b);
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

const add = (a: Float64Array, b: Float64Array) => a.map((v, j) => v + b[j]);

function embed(m: Model, tok: number, pos: number): Float64Array {
  const E = m.w.get("emb")!;
  const pe = position(pos, m.d);
  const s = Math.sqrt(m.d);
  const x = new Float64Array(m.d);
  for (let j = 0; j < m.d; j++) x[j] = E[tok * m.d + j] * s + pe[j];
  return x;
}

function ffn(m: Model, p: string, x: Float64Array): Float64Array {
  const w = (k: string) => m.w.get(`${p}.${k}`)!;
  const f = affine(x, w("w1"), w("b1"), m.ff);
  for (let j = 0; j < f.length; j++) f[j] = Math.max(0, f[j]);
  return affine(f, w("w2"), w("b2"), m.d);
}

/**
 * Attention of the query rows Q (each d wide, all heads) over key rows K and
 * value rows Vs, without the keys in hidden. Returns the projected outputs and
 * the weights, [head][query] -> one row over the keys.
 */
function attend(
  m: Model,
  p: string,
  Q: Float64Array[],
  K: Float64Array[],
  Vs: Float64Array[],
  hidden: ReadonlySet<number> | null = null,
): { out: Float64Array[]; weights: Float64Array[][] } {
  const { d, H } = m;
  const dh = d / H;
  const scale = 1 / Math.sqrt(dh);
  const weights: Float64Array[][] = Array.from({ length: H }, () => []);
  const out = Q.map((q) => {
    const y = new Float64Array(d);
    for (let hh = 0; hh < H; hh++) {
      const o = hh * dh;
      const s = new Float64Array(K.length);
      for (let u = 0; u < K.length; u++) {
        if (hidden?.has(u)) {
          s[u] = -Infinity;
          continue;
        }
        let dot = 0;
        for (let j = 0; j < dh; j++) dot += q[o + j] * K[u][o + j];
        s[u] = dot * scale;
      }
      const a = softmax(s);
      weights[hh].push(a);
      for (let u = 0; u < K.length; u++) for (let j = 0; j < dh; j++) y[o + j] += a[u] * Vs[u][o + j];
    }
    return affine(y, m.w.get(`${p}.wo`)!, m.w.get(`${p}.bo`)!, d);
  });
  return { out, weights };
}

const proj = (m: Model, p: string, k: "q" | "k" | "v", x: Float64Array) =>
  affine(x, m.w.get(`${p}.w${k}`)!, m.w.get(`${p}.b${k}`)!, m.d);

/** The encoder over the whole source at once (no mask: every position is observed). */
export function encodeSource(m: Model, ids: number[]): Float64Array[] {
  let xs = ids.map((tok, i) => embed(m, tok, i));
  for (let l = 0; l < m.enc; l++) {
    const p = `e${l}.sa`;
    const { out } = attend(m, p, xs.map((x) => proj(m, p, "q", x)), xs.map((x) => proj(m, p, "k", x)), xs.map((x) => proj(m, p, "v", x)));
    const g = (k: string) => m.w.get(`e${l}.${k}`)!;
    xs = xs.map((x, i) => layerNorm(add(x, out[i]), g("ln1.g"), g("ln1.b")));
    xs = xs.map((x) => layerNorm(add(x, ffn(m, `e${l}.ff`, x)), g("ln2.g"), g("ln2.b")));
  }
  return xs;
}

export interface Run {
  /** Tokens emitted, ending with EOS unless TGT_LEN steps ran out. */
  out: number[];
  /** Probability of each emitted token. */
  p: number[];
  /** [layer][head][step]: cross-attention over the source positions. */
  cross: Float64Array[][][];
}

/**
 * Greedy decoding as at inference: the encoder runs once, each decoder layer
 * makes its cross-attention keys and values from it once, and each step feeds
 * back the previous output and adds one self-attention key and value per layer.
 */
export function generate(m: Model, src: number[], covered: ReadonlySet<number> = new Set()): Run {
  const layers = Array.from({ length: m.dec }, (_, l) => l);
  const mem = encodeSource(m, src);
  const ck = layers.map((l) => mem.map((x) => proj(m, `d${l}.ca`, "k", x)));
  const cv = layers.map((l) => mem.map((x) => proj(m, `d${l}.ca`, "v", x)));
  const sk: Float64Array[][] = layers.map(() => []);
  const sv: Float64Array[][] = layers.map(() => []);
  const cross = layers.map(() => Array.from({ length: m.H }, () => [] as Float64Array[]));
  const out: number[] = [];
  const p: number[] = [];
  let tok = BOS;
  for (let t = 0; t < TGT_LEN && tok !== EOS; t++) {
    let h = embed(m, tok, t);
    for (const l of layers) {
      const g = (k: string) => m.w.get(`d${l}.${k}`)!;
      const sp = `d${l}.sa`;
      const cp = `d${l}.ca`;
      sk[l].push(proj(m, sp, "k", h));
      sv[l].push(proj(m, sp, "v", h));
      const a = attend(m, sp, [proj(m, sp, "q", h)], sk[l], sv[l]);
      h = layerNorm(add(h, a.out[0]), g("ln1.g"), g("ln1.b"));
      const c = attend(m, cp, [proj(m, cp, "q", h)], ck[l], cv[l], covered);
      h = layerNorm(add(h, c.out[0]), g("ln2.g"), g("ln2.b"));
      h = layerNorm(add(h, ffn(m, `d${l}.ff`, h)), g("ln3.g"), g("ln3.b"));
      c.weights.forEach((w, hh) => cross[l][hh].push(w[0]));
    }
    const pr = softmax(logits(m, h));
    tok = pr.indexOf(Math.max(...pr));
    out.push(tok);
    p.push(pr[tok]);
  }
  return { out, p, cross };
}

function logits(m: Model, h: Float64Array): Float64Array {
  const E = m.w.get("emb")!;
  const z = new Float64Array(m.V);
  for (let c = 0; c < m.V; c++) {
    let s = 0;
    for (let j = 0; j < m.d; j++) s += h[j] * E[c * m.d + j];
    z[c] = s;
  }
  return z;
}


export interface View {
  /** The source letters the model reads. */
  src: string[];
  covered: number[];
  /** The letters written, without the end token, and what it writes with nothing covered. */
  out: string[];
  open: string[];
  /** One row per letter written: weight on each source letter, the mean over the heads of the last decoder layer. */
  weights: number[][];
}

const round = (x: number) => Math.round(x * 1000) / 1000;

export function read(m: Model, text: string, covered: Iterable<number> = []): View {
  const { ids } = encode(m, text);
  // With every letter covered there is nothing to attend to.
  const hide = new Set([...covered].filter((i) => i < ids.length));
  const src = ids.map((i) => m.chars[i] || "?");
  const letters = (run: Run) => run.out.filter((i) => i !== EOS).map((i) => m.chars[i] || "?");
  if (!ids.length || hide.size === ids.length) return { src, covered: [...hide], out: [], open: ids.length ? letters(generate(m, ids)) : [], weights: [] };
  const run = generate(m, ids, hide);
  const heads = run.cross[m.dec - 1];
  const out = letters(run);
  return {
    src,
    covered: [...hide].sort((a, b) => a - b),
    out,
    open: hide.size ? letters(generate(m, ids)) : out,
    weights: out.map((_, t) => src.map((_, j) => round(heads.reduce((s, h) => s + h[t][j], 0) / m.H))),
  };
}
