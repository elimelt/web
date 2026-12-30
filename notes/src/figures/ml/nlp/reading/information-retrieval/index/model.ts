// BM25 over a piece of the SciFact index: the lengths of all 5,183 abstracts and
// the postings of the terms in excerpt.json. An abstract with none of a query's
// terms scores 0, so any query made of these terms is ranked exactly.
//   weight = ln(1 + (N - df + 0.5) / (df + 0.5)) * tf / (tf + k1 * (1 - b + b * length / mean))

import raw from "./excerpt.json" with { type: "json" };

export interface Term {
  term: string;
  df: number;
  docs: Int32Array;
  tfs: Int32Array;
}

const bytes = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function* varints(b: Uint8Array): Generator<number, void> {
  for (let i = 0; i < b.length; i++) {
    let n = b[i] & 127;
    for (let shift = 7; b[i] > 127; shift += 7) n |= (b[++i] & 127) << shift;
    yield n;
  }
}

export const LENGTHS = Int32Array.from(varints(bytes(raw.lengths)));
export const N = LENGTHS.length;
export const MEAN = LENGTHS.reduce((a, n) => a + n, 0) / N;
export const RIGHT = raw.right as { "1088": number; "1100": number };
export const title = (doc: number): string | undefined => (raw.titles as Record<string, string>)[doc];

const TERMS: Term[] = [];
{
  const next = varints(bytes(raw.postings));
  const read = () => next.next().value as number;
  raw.terms.forEach((term, k) => {
    const df = raw.df[k];
    const t: Term = { term, df, docs: new Int32Array(df), tfs: new Int32Array(df) };
    for (let j = 0, doc = -1; j < df; j++) {
      const v = read();
      doc += (v >> 2) + 1;
      t.docs[j] = doc;
      t.tfs[j] = (v & 3) === 3 ? 4 + read() : (v & 3) + 1;
    }
    TERMS.push(t);
  });
}
const FORMS = new Map<string, Term>();
raw.forms.forEach((list, k) => list.split(" ").forEach((w) => FORMS.set(w, TERMS[k])));

const STOP = new Set(
  "a an and are as at be but by for if in into is it no not of on or such that the their then there these they this to was will with".split(" "),
);

export interface Word {
  /** As typed, joined with a hyphen's other half only by what the reader sees: "BCL" and "2" are two words. */
  text: string;
  term: Term | null;
}
export interface Query {
  words: Word[];
  /** Typed words this excerpt can't look up. */
  unknown: string[];
}

export function parse(text: string): Query {
  const words: Word[] = [];
  const unknown: string[] = [];
  for (const [w] of text.matchAll(/[A-Za-z0-9]+/g)) {
    const low = w.toLowerCase();
    if (STOP.has(low)) continue;
    const term = FORMS.get(low) ?? null;
    if (term) words.push({ text: w, term });
    else if (!unknown.includes(w)) unknown.push(w);
  }
  return { words, unknown };
}

export const rarity = (df: number): number => Math.log(1 + (N - df + 0.5) / (df + 0.5));

export interface Part {
  text: string;
  tf: number;
  value: number;
}
export interface Hit {
  doc: number;
  score: number;
  rank: number;
}

export function scores(q: Query, k1 = 0.9, b = 0.4): Float64Array {
  const s = new Float64Array(N);
  for (const { term } of q.words) {
    const idf = rarity(term!.df);
    term!.docs.forEach((d, j) => {
      const tf = term!.tfs[j];
      s[d] += (idf * tf) / (tf + k1 * (1 - b + (b * LENGTHS[d]) / MEAN));
    });
  }
  return s;
}

/** The first k, best first. Equal scores keep the collection's order, and zero never counts as found. */
export function top(s: Float64Array, k: number): Hit[] {
  const best: number[] = [];
  for (let d = 0; d < N; d++) {
    if (s[d] <= 0 || (best.length === k && s[d] <= s[best[k - 1]])) continue;
    let at = best.length;
    while (at > 0 && s[best[at - 1]] < s[d]) at--;
    best.splice(at, 0, d);
    if (best.length > k) best.pop();
  }
  return best.map((doc, i) => ({ doc, score: s[doc], rank: i + 1 }));
}

/** One more than the number of abstracts that score higher. */
export function rankOf(s: Float64Array, doc: number): number {
  let n = 1;
  for (let d = 0; d < N; d++) if (s[d] > s[doc]) n++;
  return n;
}

/** What each word of the query gave one abstract, in the query's order; a repeated word is added up. */
export function parts(q: Query, doc: number, k1 = 0.9, b = 0.4): Part[] {
  const out = new Map<Term, Part>();
  for (const { text, term } of q.words) {
    const j = term!.docs.indexOf(doc);
    const tf = j < 0 ? 0 : term!.tfs[j];
    const value = tf ? (rarity(term!.df) * tf) / (tf + k1 * (1 - b + (b * LENGTHS[doc]) / MEAN)) : 0;
    const p = out.get(term!);
    if (p) p.value += value;
    else out.set(term!, { text, tf, value });
  }
  return [...out.values()];
}
