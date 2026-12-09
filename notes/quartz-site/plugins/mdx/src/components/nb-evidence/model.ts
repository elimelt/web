// Multinomial Naive Bayes over recorded token counts. The counts come from
// figure_data.py: all 2,000 reviews of the Pang & Lee polarity corpus, with
// the vocabulary cut to its 5,000 most frequent words. Smoothing happens here,
// so the add-k constant can change in the browser:
//   P(w|c) = (count(w,c) + k) / (sum_w' count(w',c) + k|V|)
// and the decision is the sign of
//   log P(+)/P(-) + sum over tokens of log P(w|+)/P(w|-).
// Tokens outside the vocabulary are dropped, as in SLP3 Fig. B.2.

export interface Data {
  token: string;
  /** Training documents per class: [negative, positive]. */
  docs: [number, number];
  /** The vocabulary, space-separated. */
  words: string;
  neg: number[];
  pos: number[];
}

export interface Model {
  words: string[];
  index: Map<string, number>;
  neg: number[];
  pos: number[];
  /** Total in-vocabulary tokens per class. */
  totNeg: number;
  totPos: number;
  /** log P(+) - log P(-). */
  priorLogRatio: number;
}

export interface TokenRow {
  word: string;
  /** Occurrences in the text. */
  n: number;
  pos: number;
  neg: number;
  /** log P(w|+) - log P(w|-). */
  llr: number;
  /** n * llr. */
  contrib: number;
}

export interface Explanation {
  rows: TokenRow[];
  /** Out-of-vocabulary word types, in order of first appearance, with their occurrence counts. */
  dropped: { word: string; n: number }[];
  tokens: number;
  priorLogRatio: number;
  /** log P(+|d) - log P(-|d). */
  total: number;
  /** log P(-|d), log P(+|d). */
  logProba: [number, number];
  pPos: number;
}

export function buildModel(data: Data): Model {
  const words = data.words.split(" ");
  if (words.length !== data.pos.length || words.length !== data.neg.length) throw new Error("NBEvidence: count arrays do not match the vocabulary");
  const index = new Map(words.map((w, i) => [w, i] as [string, number]));
  const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
  return {
    words,
    index,
    neg: data.neg,
    pos: data.pos,
    totNeg: sum(data.neg),
    totPos: sum(data.pos),
    priorLogRatio: Math.log(data.docs[1]) - Math.log(data.docs[0]),
  };
}

/** scikit-learn's analyzer with token_pattern [a-z0-9]+ and lowercase=True. */
export const tokenize = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** Smoothed log P(w|c) for both classes. */
export function logLik(m: Model, i: number, k: number): { neg: number; pos: number } {
  const V = m.words.length;
  return {
    neg: Math.log(m.neg[i] + k) - Math.log(m.totNeg + k * V),
    pos: Math.log(m.pos[i] + k) - Math.log(m.totPos + k * V),
  };
}

export function llr(m: Model, i: number, k: number): number {
  const l = logLik(m, i, k);
  return l.pos - l.neg;
}

export function explain(m: Model, text: string, k: number): Explanation {
  const toks = tokenize(text);
  const counts = new Map<string, number>();
  for (const t of toks) counts.set(t, (counts.get(t) ?? 0) + 1);
  const rows: TokenRow[] = [];
  const dropped: { word: string; n: number }[] = [];
  let jointNeg = 0;
  let jointPos = 0;
  for (const [word, n] of counts) {
    const i = m.index.get(word);
    if (i === undefined) {
      dropped.push({ word, n });
      continue;
    }
    const l = logLik(m, i, k);
    jointNeg += n * l.neg;
    jointPos += n * l.pos;
    rows.push({ word, n, pos: m.pos[i], neg: m.neg[i], llr: l.pos - l.neg, contrib: n * (l.pos - l.neg) });
  }
  rows.sort((a, b) => Math.abs(b.contrib) - Math.abs(a.contrib) || a.word.localeCompare(b.word));
  const total = m.priorLogRatio + (jointPos - jointNeg);
  // log P(c|d) = joint(c) - logsumexp(joint); only the difference matters.
  const lse = total > 0 ? total + Math.log1p(Math.exp(-total)) : Math.log1p(Math.exp(total));
  const logProba: [number, number] = [-lse, total - lse];
  return { rows, dropped, tokens: toks.length, priorLogRatio: m.priorLogRatio, total, logProba, pPos: Math.exp(logProba[1]) };
}
