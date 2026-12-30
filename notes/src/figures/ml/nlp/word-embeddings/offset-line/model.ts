// Nearest neighbours and analogies by offset over a small set of word2vec
// vectors, written by export_figure.py. No DOM, so tests and the build run it.
//
// vectors.bin layout (little-endian):
//   6 x uint32   magic "WEMB", N words, d dimensions, Q questions, word bytes, section bytes
//   UTF-8        the N words, most frequent first, joined by "\n"
//   UTF-8        the analogy section names, joined by "\n"
//   N*d int8     each word's unit vector scaled so its largest entry is 127
//   Q*4 uint16   analogy questions a : b :: c : d as word indices
//   Q uint8      each question's section

export const MAGIC = 0x424d4557;

export interface Embeddings {
  n: number;
  d: number;
  words: string[];
  index: Map<string, number>;
  /** Unit-length rows, n * d, decoded from int8 and renormalized. */
  vectors: Float64Array;
  sections: string[];
  /** Q * 4 word indices. */
  questions: Uint16Array;
  section: Uint8Array;
}

export interface Scored {
  idx: number;
  cos: number;
}

export function decode(bytes: Uint8Array): Embeddings {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const h = (i: number) => view.getUint32(4 * i, true);
  if (h(0) !== MAGIC) throw new Error("not a WEMB file");
  const [n, d, q, wl, sl] = [h(1), h(2), h(3), h(4), h(5)];
  let p = 24;
  const text = new TextDecoder();
  const words = text.decode(bytes.subarray(p, p + wl)).split("\n");
  p += wl;
  const sections = text.decode(bytes.subarray(p, p + sl)).split("\n");
  p += sl;
  if (words.length !== n) throw new Error(`expected ${n} words, found ${words.length}`);
  const vectors = new Float64Array(n * d);
  for (let i = 0; i < n; i++) {
    let ss = 0;
    for (let j = 0; j < d; j++) {
      const x = view.getInt8(p + i * d + j);
      vectors[i * d + j] = x;
      ss += x * x;
    }
    const inv = 1 / Math.sqrt(ss);
    for (let j = 0; j < d; j++) vectors[i * d + j] *= inv;
  }
  p += n * d;
  const questions = new Uint16Array(4 * q);
  for (let i = 0; i < 4 * q; i++) questions[i] = view.getUint16(p + 2 * i, true);
  p += 8 * q;
  const section = bytes.slice(p, p + q);
  if (section.length !== q) throw new Error("truncated file");
  const index = new Map(words.map((w, i) => [w, i] as [string, number]));
  return { n, d, words, index, vectors, sections, questions, section };
}

function dot(e: Embeddings, i: number, t: ArrayLike<number>): number {
  const { d, vectors } = e;
  let s = 0;
  for (let j = 0; j < d; j++) s += vectors[i * d + j] * t[j];
  return s;
}

/** The k largest scores, ties to the lower index, skipping indices in skip. */
function topK(scores: Float64Array, k: number, skip: number[]): Scored[] {
  const best: Scored[] = [];
  for (let i = 0; i < scores.length; i++) {
    if (skip.includes(i)) continue;
    const s = scores[i];
    if (best.length === k && s <= best[k - 1].cos) continue;
    let at = best.length;
    while (at > 0 && best[at - 1].cos < s) at--;
    best.splice(at, 0, { idx: i, cos: s });
    if (best.length > k) best.pop();
  }
  return best;
}

/** Cosine of every word with the query vector t (t need not be unit length). */
export function cosines(e: Embeddings, t: ArrayLike<number>): Float64Array {
  let nt = 0;
  for (let j = 0; j < e.d; j++) nt += t[j] * t[j];
  const inv = 1 / Math.sqrt(nt);
  const out = new Float64Array(e.n);
  for (let i = 0; i < e.n; i++) out[i] = dot(e, i, t) * inv;
  return out;
}

export function row(e: Embeddings, i: number): Float64Array {
  return e.vectors.subarray(i * e.d, (i + 1) * e.d);
}

/** The k nearest words to word i by cosine similarity, i itself left out. */
export function neighbours(e: Embeddings, i: number, k: number): Scored[] {
  return topK(cosines(e, row(e, i)), k, [i]);
}

/** b - a + c over unit vectors, the 3CosAdd target for a : b :: c : ?. */
export function offset(e: Embeddings, a: number, b: number, c: number): Float64Array {
  const t = new Float64Array(e.d);
  const [va, vb, vc] = [row(e, a), row(e, b), row(e, c)];
  for (let j = 0; j < e.d; j++) t[j] = vb[j] - va[j] + vc[j];
  return t;
}

export interface Analogy {
  top: Scored[];
  /** 1-based rank of each query word among all n words by cos(x, b - a + c). */
  queryRanks: [number, number, number];
}

/** 3CosAdd: the words x maximizing cos(x, b - a + c), with or without a, b, c as candidates. */
export function analogy(e: Embeddings, a: number, b: number, c: number, k: number, exclude: boolean): Analogy {
  const s = cosines(e, offset(e, a, b, c));
  const rank = (i: number) => {
    let r = 1;
    for (let j = 0; j < e.n; j++) if (s[j] > s[i] || (s[j] === s[i] && j < i)) r++;
    return r;
  };
  return { top: topK(s, k, exclude ? [a, b, c] : []), queryRanks: [rank(a), rank(b), rank(c)] };
}

export interface Accuracy {
  correct: number;
  total: number;
  /** [correct, total] per section. */
  sections: [number, number][];
  /** Questions whose unrestricted top answer is a, b or c; and c or b alone. */
  topIsQuery: number;
  topIsC: number;
  topIsB: number;
  /** Questions answered by c's nearest neighbour alone (a, b and c excluded), Linzen's ONLY-B baseline. */
  onlyC: number;
  /** The same with only c excluded. */
  onlyCFree: number;
}

/** Scores every stored question by 3CosAdd, with or without excluding the query words. */
export function accuracy(e: Embeddings, exclude: boolean): Accuracy {
  const q = e.section.length;
  const sections: [number, number][] = e.sections.map(() => [0, 0]);
  let correct = 0;
  let topIsQuery = 0;
  let topIsC = 0;
  let topIsB = 0;
  let onlyC = 0;
  let onlyCFree = 0;
  for (let i = 0; i < q; i++) {
    const [a, b, c, want] = e.questions.subarray(4 * i, 4 * i + 4);
    const t = offset(e, a, b, c);
    let best = -1;
    let bestS = -Infinity;
    let bestAny = -1;
    let bestAnyS = -Infinity;
    let nearC = -1;
    let nearCS = -Infinity;
    let nearAny = -1;
    let nearAnyS = -Infinity;
    const vc = row(e, c);
    for (let x = 0; x < e.n; x++) {
      const s = dot(e, x, t);
      if (x !== c) {
        const sc = dot(e, x, vc);
        if (sc > nearAnyS) {
          nearAnyS = sc;
          nearAny = x;
        }
        if (x !== a && x !== b && sc > nearCS) {
          nearCS = sc;
          nearC = x;
        }
      }
      if (s > bestAnyS) {
        bestAnyS = s;
        bestAny = x;
      }
      if (x !== a && x !== b && x !== c && s > bestS) {
        bestS = s;
        best = x;
      }
    }
    const top = exclude ? best : bestAny;
    const ok = top === want;
    correct += ok ? 1 : 0;
    sections[e.section[i]][0] += ok ? 1 : 0;
    sections[e.section[i]][1] += 1;
    if (bestAny === a || bestAny === b || bestAny === c) topIsQuery++;
    if (bestAny === c) topIsC++;
    if (bestAny === b) topIsB++;
    if (nearC === want) onlyC++;
    if (nearAny === want) onlyCFree++;
  }
  return { correct, total: q, sections, topIsQuery, topIsC, topIsB, onlyC, onlyCFree };
}

/** Normalizes typed input to the vocabulary's form: lowercase, trimmed. */
export function lookupWord(e: Embeddings, text: string): number | undefined {
  return e.index.get(text.trim().toLowerCase());
}
