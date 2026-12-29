// A Llama that runs in the page: Karpathy's stories260K (5 layers, width 64,
// 8 query heads sharing 4 key-value heads, 512-piece vocabulary, MIT license),
// trained on TinyStories. Weights ship as 16-bit floats; everything is
// computed in 32-bit floats, one token at a time and in one fixed order, so a
// K,V pair is bit-for-bit the same whether its prompt was run whole or in
// pieces.
//
// The file is written by content/ml/serving-systems/prefix-caching-experiments/pack_model.py:
//   u32 dim, hidden, layers, heads, kvHeads, vocab, maxLen, vocabBytes
//   vocabBytes of JSON: [[piece, score], ...], padded to an even length
//   f16 weights in llama2.c order, with the output matrix tied to the embedding

export interface KV {
  /** Tokens held. */
  n: number;
  /** One array per layer, n * kvHeads * headDim values each. */
  k: Float32Array[];
  v: Float32Array[];
}

export interface Next {
  /** Logits after the last token. */
  logits: Float32Array;
  /** The cache that was passed in, extended by the tokens that were run. */
  kv: KV;
}

const half = (h: number): number => {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 31;
  const f = h & 1023;
  if (e === 0) return s * f * 2 ** -24;
  return s * (1 + f / 1024) * 2 ** (e - 15);
};

export class TinyLlama {
  readonly dim: number;
  readonly layers: number;
  readonly maxLen: number;
  /** Floats of K (or of V) per token and layer. */
  readonly kvWidth: number;
  private readonly hidden: number;
  private readonly heads: number;
  private readonly kvHeads: number;
  private readonly headDim: number;
  private readonly vocab: number;
  private readonly pieces: string[];
  private readonly scores: number[];
  private readonly ids = new Map<string, number>();
  private readonly emb: Float32Array;
  private readonly attNorm: Float32Array[] = [];
  private readonly wq: Float32Array[] = [];
  private readonly wk: Float32Array[] = [];
  private readonly wv: Float32Array[] = [];
  private readonly wo: Float32Array[] = [];
  private readonly ffNorm: Float32Array[] = [];
  private readonly w1: Float32Array[] = [];
  private readonly w2: Float32Array[] = [];
  private readonly w3: Float32Array[] = [];
  private readonly norm: Float32Array;
  private readonly freq: Float64Array;

  constructor(file: ArrayBuffer) {
    const head = new Uint32Array(file, 0, 8);
    [this.dim, this.hidden, this.layers, this.heads, this.kvHeads, this.vocab, this.maxLen] = head;
    this.headDim = this.dim / this.heads;
    this.kvWidth = this.kvHeads * this.headDim;
    const entries = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 32, head[7]))) as [string, number][];
    this.pieces = entries.map((e) => e[0]);
    this.scores = entries.map((e) => e[1]);
    this.pieces.forEach((p, i) => this.ids.has(p) || this.ids.set(p, i));
    const raw = new Uint16Array(file, 32 + head[7] + (head[7] % 2));
    let at = 0;
    const take = (n: number): Float32Array => {
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = half(raw[at++]);
      return out;
    };
    const each = (into: Float32Array[], n: number) => {
      for (let l = 0; l < this.layers; l++) into.push(take(n));
    };
    const { dim, hidden } = this;
    this.emb = take(this.vocab * dim);
    each(this.attNorm, dim);
    each(this.wq, dim * dim);
    each(this.wk, this.kvWidth * dim);
    each(this.wv, this.kvWidth * dim);
    each(this.wo, dim * dim);
    each(this.ffNorm, dim);
    each(this.w1, hidden * dim);
    each(this.w2, dim * hidden);
    each(this.w3, hidden * dim);
    this.norm = take(dim);
    if (at !== raw.length) throw new Error(`weights: read ${at} of ${raw.length} values`);
    this.freq = Float64Array.from({ length: this.headDim / 2 }, (_, i) => 10000 ** (-2 * i / this.headDim));
  }

  empty(): KV {
    return { n: 0, k: Array.from({ length: this.layers }, () => new Float32Array(0)), v: Array.from({ length: this.layers }, () => new Float32Array(0)) };
  }

  /** The tokens [from, to) of a cache, as a cache of their own. */
  slice(kv: KV, from: number, to: number): KV {
    const w = this.kvWidth;
    return { n: to - from, k: kv.k.map((a) => a.slice(from * w, to * w)), v: kv.v.map((a) => a.slice(from * w, to * w)) };
  }

  concat(parts: KV[]): KV {
    const join = (arrays: Float32Array[]): Float32Array => {
      const out = new Float32Array(arrays.reduce((s, a) => s + a.length, 0));
      let at = 0;
      for (const a of arrays) {
        out.set(a, at);
        at += a.length;
      }
      return out;
    };
    const layers = Array.from({ length: this.layers }, (_, l) => l);
    return { n: parts.reduce((s, p) => s + p.n, 0), k: layers.map((l) => join(parts.map((p) => p.k[l]))), v: layers.map((l) => join(parts.map((p) => p.v[l]))) };
  }

  /** Runs tokens after the ones already in past. */
  run(tokens: number[], past: KV = this.empty()): Next {
    const { dim, hidden, layers, heads, headDim, kvWidth, freq } = this;
    const total = past.n + tokens.length;
    if (!tokens.length) throw new Error("run needs at least one token");
    if (total > this.maxLen) throw new Error(`prompt of ${total} tokens; the model takes ${this.maxLen}`);
    const grow = (a: Float32Array): Float32Array => {
      const b = new Float32Array(total * kvWidth);
      b.set(a);
      return b;
    };
    const kv: KV = { n: total, k: past.k.map(grow), v: past.v.map(grow) };
    const share = heads / this.kvHeads;
    const x = new Float32Array(dim);
    const z = new Float32Array(dim);
    const q = new Float32Array(dim);
    const y = new Float32Array(dim);
    const a = new Float32Array(hidden);
    const w = new Float32Array(total);
    const rms = (from: Float32Array, gain: Float32Array) => {
      let s = 0;
      for (let i = 0; i < dim; i++) s += from[i] * from[i];
      const r = 1 / Math.sqrt(s / dim + 1e-5);
      for (let i = 0; i < dim; i++) z[i] = from[i] * r * gain[i];
    };
    const mul = (m: Float32Array, v: Float32Array, out: Float32Array, at: number, rows: number, cols: number) => {
      for (let r = 0; r < rows; r++) {
        let s = 0;
        const o = r * cols;
        for (let c = 0; c < cols; c++) s += m[o + c] * v[c];
        out[at + r] = s;
      }
    };
    for (let t = 0; t < tokens.length; t++) {
      const pos = past.n + t;
      const cos = Array.from(freq, (f) => Math.cos(pos * f));
      const sin = Array.from(freq, (f) => Math.sin(pos * f));
      const rotate = (v: Float32Array, at: number, n: number) => {
        for (let i = 0; i < n; i += 2) {
          const j = (i % headDim) / 2;
          const re = v[at + i];
          const im = v[at + i + 1];
          v[at + i] = re * cos[j] - im * sin[j];
          v[at + i + 1] = re * sin[j] + im * cos[j];
        }
      };
      x.set(this.emb.subarray(tokens[t] * dim, (tokens[t] + 1) * dim));
      for (let l = 0; l < layers; l++) {
        const K = kv.k[l];
        const V = kv.v[l];
        const at = pos * kvWidth;
        rms(x, this.attNorm[l]);
        mul(this.wq[l], z, q, 0, dim, dim);
        mul(this.wk[l], z, K, at, kvWidth, dim);
        mul(this.wv[l], z, V, at, kvWidth, dim);
        rotate(q, 0, dim);
        rotate(K, at, kvWidth);
        y.fill(0);
        for (let h = 0; h < heads; h++) {
          const qo = h * headDim;
          const ko = Math.floor(h / share) * headDim;
          let top = -Infinity;
          for (let p = 0; p <= pos; p++) {
            let s = 0;
            const o = p * kvWidth + ko;
            for (let i = 0; i < headDim; i++) s += q[qo + i] * K[o + i];
            w[p] = s / Math.sqrt(headDim);
            if (w[p] > top) top = w[p];
          }
          let sum = 0;
          for (let p = 0; p <= pos; p++) sum += w[p] = Math.exp(w[p] - top);
          for (let p = 0; p <= pos; p++) {
            const g = w[p] / sum;
            const o = p * kvWidth + ko;
            for (let i = 0; i < headDim; i++) y[qo + i] += g * V[o + i];
          }
        }
        mul(this.wo[l], y, q, 0, dim, dim);
        for (let i = 0; i < dim; i++) x[i] += q[i];
        rms(x, this.ffNorm[l]);
        const f1 = this.w1[l];
        const f3 = this.w3[l];
        for (let r = 0; r < hidden; r++) {
          let s = 0;
          let g = 0;
          const o = r * dim;
          for (let c = 0; c < dim; c++) {
            s += f1[o + c] * z[c];
            g += f3[o + c] * z[c];
          }
          a[r] = (s / (1 + Math.exp(-s))) * g;
        }
        mul(this.w2[l], a, q, 0, dim, hidden);
        for (let i = 0; i < dim; i++) x[i] += q[i];
      }
    }
    rms(x, this.norm);
    const logits = new Float32Array(this.vocab);
    mul(this.emb, z, logits, 0, this.vocab, dim);
    return { logits, kv };
  }

  /** llama2.c's tokenizer: characters, then the best-scoring merge until none is left. */
  encode(text: string, first = true): number[] {
    const out = first ? [1] : [];
    if (text) out.push(this.ids.get(" ")!);
    for (const ch of text) {
      const id = this.ids.get(ch);
      if (id !== undefined) out.push(id);
      else for (const byte of new TextEncoder().encode(ch)) out.push(byte + 3);
    }
    for (;;) {
      let best = -1e10;
      let where = -1;
      let what = 0;
      for (let i = 0; i + 1 < out.length; i++) {
        const id = this.ids.get(this.pieces[out[i]] + this.pieces[out[i + 1]]);
        if (id !== undefined && this.scores[id] > best) {
          best = this.scores[id];
          where = i;
          what = id;
        }
      }
      if (where < 0) return out;
      out.splice(where, 2, what);
    }
  }

  /** The likeliest next word, pieced together greedily, and its probability. */
  nextWord(from: Next): { word: string; p: number } {
    let { logits, kv } = from;
    let word = "";
    let p = 1;
    for (let step = 0; step < 8; step++) {
      let top = 0;
      for (let i = 1; i < logits.length; i++) if (logits[i] > logits[top]) top = i;
      const piece = this.pieces[top];
      if (word && !/^[a-z']/.test(piece)) break;
      let sum = 0;
      for (const v of logits) sum += Math.exp(v - logits[top]);
      p /= sum;
      word += piece;
      if (kv.n >= this.maxLen) break;
      ({ logits, kv } = this.run([top], kv));
    }
    return { word: word.trim(), p };
  }

  /** Probability that the text comes next. */
  chance(from: Next, text: string): number {
    let { logits, kv } = from;
    let p = 1;
    for (const id of this.encode(text, false)) {
      let sum = 0;
      for (const v of logits) sum += Math.exp(v - logits[id]);
      p /= sum;
      ({ logits, kv } = this.run([id], kv));
    }
    return p;
  }
}

/** Whether token a of one cache and token b of another hold the same bits in a layer. */
export function sameKV(x: KV, a: number, y: KV, b: number, layer: number, width: number): boolean {
  for (let i = 0; i < width; i++) {
    if (x.k[layer][a * width + i] !== y.k[layer][b * width + i]) return false;
    if (x.v[layer][a * width + i] !== y.v[layer][b * width + i]) return false;
  }
  return true;
}

const URL = "/ml/serving-systems/prefix-caching/stories260k.f16.bin";
let loading: Promise<TinyLlama> | null = null;

/** Fetches the weights once per page visit, however many figures ask. */
export function loadTinyLlama(): Promise<TinyLlama> {
  loading ??= fetch(URL)
    .then((r) => {
      if (!r.ok) throw new Error(`${URL}: ${r.status}`);
      return r.arrayBuffer();
    })
    .then((b) => new TinyLlama(b))
    .catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}
