// CSLS hubness correction over the notes' document-view similarities, free of
// the DOM. The link-discovery pipeline's generator scores a pair by
// csls(a, b) = 2 cos(a, b) - r(a) - r(b), where r(x) is the mean cosine of x
// to its ten nearest other documents. The k-occurrence N_k(x) counts the
// documents whose top-k list contains x; hubs have large N_k.

export const K = 10;

export interface Raw {
  source: string;
  n: number;
  ids: string[];
  titles: string[];
  /** Base64 of the upper triangle (row by row, diagonal left out) as little-endian float16. */
  upper: string;
}

export interface Corpus {
  n: number;
  ids: string[];
  titles: string[];
  /** Cosine similarities, row-major n x n, with the diagonal set to -Infinity. */
  cos: Float64Array;
}

/** IEEE 754 half precision to a number. */
export function half(bits: number): number {
  const s = bits & 0x8000 ? -1 : 1;
  const e = (bits >> 10) & 0x1f;
  const f = bits & 0x3ff;
  if (e === 0) return s * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * 2 ** (e - 15) * (1 + f / 1024);
}

export function decode(raw: Raw): Corpus {
  const bin = atob(raw.upper);
  const n = raw.n;
  const cos = new Float64Array(n * n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    cos[i * n + i] = -Infinity;
    for (let j = i + 1; j < n; j++) {
      const v = half(bin.charCodeAt(2 * k) | (bin.charCodeAt(2 * k + 1) << 8));
      cos[i * n + j] = v;
      cos[j * n + i] = v;
      k++;
    }
  }
  return { n, ids: raw.ids, titles: raw.titles, cos };
}

/** Indices of the k largest scores in row i of an n x n matrix, ties to the lower index. */
export function topK(M: Float64Array, n: number, i: number, k = K): number[] {
  const idx: number[] = [];
  for (let j = 0; j < n; j++) if (j !== i) idx.push(j);
  idx.sort((a, b) => M[i * n + b] - M[i * n + a] || a - b);
  return idx.slice(0, k);
}

/** Each document's local density: the mean cosine to its k nearest other documents. */
export function density(c: Corpus, k = K): Float64Array {
  const r = new Float64Array(c.n);
  for (let i = 0; i < c.n; i++) {
    const top = topK(c.cos, c.n, i, k);
    r[i] = top.reduce((s, j) => s + c.cos[i * c.n + j], 0) / top.length;
  }
  return r;
}

export function csls(c: Corpus, r: Float64Array = density(c)): Float64Array {
  const { n } = c;
  const M = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) M[i * n + j] = i === j ? -Infinity : 2 * c.cos[i * n + j] - r[i] - r[j];
  return M;
}

export interface Analysis {
  r: Float64Array;
  csls: Float64Array;
  /** Top-k lists of every document under each score. */
  listsCos: number[][];
  listsCsls: number[][];
  /** k-occurrence of every document under each score. */
  nCos: number[];
  nCsls: number[];
}

export function kOccurrence(lists: number[][], n: number): number[] {
  const N = new Array<number>(n).fill(0);
  for (const l of lists) for (const j of l) N[j]++;
  return N;
}

export function analyze(c: Corpus): Analysis {
  const r = density(c);
  const M = csls(c, r);
  const listsCos = Array.from({ length: c.n }, (_, i) => topK(c.cos, c.n, i));
  const listsCsls = Array.from({ length: c.n }, (_, i) => topK(M, c.n, i));
  return { r, csls: M, listsCos, listsCsls, nCos: kOccurrence(listsCos, c.n), nCsls: kOccurrence(listsCsls, c.n) };
}

/** The documents whose top-k list under a score contains document j. */
export const invaded = (lists: number[][], j: number): number[] => lists.flatMap((l, i) => (l.includes(j) ? [i] : []));

/** Document indices by decreasing k-occurrence, ties to the lower index. */
export const hubs = (N: number[], count: number): number[] =>
  N.map((v, i) => i)
    .sort((a, b) => N[b] - N[a] || a - b)
    .slice(0, count);

/** Skewness of a distribution: the third standardized moment. */
export function skewness(x: number[]): number {
  const m = x.reduce((s, v) => s + v, 0) / x.length;
  const v2 = x.reduce((s, v) => s + (v - m) ** 2, 0) / x.length;
  const v3 = x.reduce((s, v) => s + (v - m) ** 3, 0) / x.length;
  return v3 / v2 ** 1.5;
}
