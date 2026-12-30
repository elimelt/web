// Multinomial Naive Bayes over recorded word counts, scored one word at a
// time. The counts come from figure_data.py: all 2,000 film reviews, the
// 5,000 most frequent words. Smoothing happens here, so it can change.

export interface Data {
  /** Training reviews: [bad, good]. */
  docs: [number, number];
  words: string;
  neg: number[];
  pos: number[];
}

export interface Model {
  index: Map<string, number>;
  neg: number[];
  pos: number[];
  /** All words counted in bad and in good reviews. */
  totNeg: number;
  totPos: number;
  prior: number;
}

export interface Step {
  word: string;
  /** Uses in good and bad reviews; null for a word outside the 5,000. */
  seen: { good: number; bad: number } | null;
  /** log of the word's rate in good reviews over its rate in bad ones. */
  weight: number;
  /** The sum before and after this word. */
  from: number;
  to: number;
}

export interface Walk {
  steps: Step[];
  /** log-odds of "good"; NaN when both products are zero. */
  sum: number;
  p: number;
}

export const LIMIT = 140;
export const OPENING = "Shrek is a boring mess";

/** Share of held-out reviews right at each setting, in percent (smoothing.json). */
export const SMOOTHING = [
  { alpha: 0, right: 81 },
  { alpha: 0.01, right: 82 },
  { alpha: 0.1, right: 82 },
  { alpha: 1, right: 82 },
  { alpha: 10, right: 82 },
  { alpha: 100, right: 66 },
  { alpha: 1000, right: 50 },
];
export const DEFAULT = 3;

export function build(data: Data): Model {
  const words = data.words.split(" ");
  if (words.length !== data.pos.length || words.length !== data.neg.length) throw new Error("nb-walk: counts and words differ in length");
  const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
  return {
    index: new Map(words.map((w, i) => [w, i] as [string, number])),
    neg: data.neg,
    pos: data.pos,
    totNeg: sum(data.neg),
    totPos: sum(data.pos),
    prior: Math.log(data.docs[1] / data.docs[0]),
  };
}

export const tokenize = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

export function weight(m: Model, i: number, alpha: number): number {
  const V = m.index.size;
  const good = Math.log(m.pos[i] + alpha) - Math.log(m.totPos + alpha * V);
  const bad = Math.log(m.neg[i] + alpha) - Math.log(m.totNeg + alpha * V);
  return good - bad;
}

export function walk(m: Model, text: string, alpha: number): Walk {
  let sum = m.prior;
  const steps = tokenize(text).map((word): Step => {
    const i = m.index.get(word);
    if (i === undefined) return { word, seen: null, weight: 0, from: sum, to: sum };
    const w = weight(m, i, alpha);
    const from = sum;
    sum += w;
    return { word, seen: { good: m.pos[i], bad: m.neg[i] }, weight: w, from, to: sum };
  });
  return { steps, sum, p: 1 / (1 + Math.exp(-sum)) };
}
