// 300 translations at eight beam widths, recorded by the sweep (dots.py). No
// DOM here: where each dot stands, what kind of output it is, and its text.

import data from "./dots.json" with { type: "json" };

export type Rule = "raw" | "norm";
export type Kind = "short" | "english" | "";
/** [shared start, shared end, middle] against the first text, or the first text itself. */
type Packed = string | [number, number, string];
type Texts = [source: string, blank: number, outputs: [Packed, number, number][], which: number[]];

export const WIDTHS = data.widths;
export const N = data.ref.length;
/** The sentence whose three translations are compared. */
export const byLine = (line: number): number => data.line.indexOf(line);
export const FIRST = byLine(462);

const english = {
  raw: data.raw.english.map((l) => new Set(l)),
  norm: data.norm.english.map((l) => new Set(l)),
};

export const ratio = (i: number, rule: Rule, k: number): number => data[rule].len[k][i] / data.ref[i];

export function kind(i: number, rule: Rule, k: number): Kind {
  if (ratio(i, rule, k) < 0.5) return "short";
  return english[rule][k].has(i) ? "english" : "";
}

/** Sentences of one kind, those that turned into it last coming first. */
export function members(of: Kind, rule: Rule, k: number): number[] {
  const since = (i: number) => {
    let j = k;
    while (j > 0 && kind(i, rule, j - 1) === of) j--;
    return j;
  };
  return Array.from({ length: N }, (_, i) => i)
    .filter((i) => kind(i, rule, k) === of)
    .sort((a, b) => since(b) - since(a) || a - b);
}

export const bleu = (rule: Rule): number[] => data[rule].bleu;
export const logp = (rule: Rule): number[] => data[rule].logp;

/** Width of a bin, in shares of the human translation's length, and the last bin's start. */
export const BIN = 0.05;
export const LAST = 1.75;
export const COLUMNS = Math.round(LAST / BIN) + 1;

/** Dots stacked two abreast over their bin: column (0 to 2 × COLUMNS) and row from the floor. */
export function stack(rule: Rule, k: number): { col: number; row: number; kind: Kind }[] {
  const bins: number[][] = Array.from({ length: COLUMNS }, () => []);
  for (let i = 0; i < N; i++) bins[Math.min(COLUMNS - 1, Math.floor(ratio(i, rule, k) / BIN + 1e-9))].push(i);
  const out = Array.from({ length: N }, () => ({ col: 0, row: 0, kind: "" as Kind }));
  bins.forEach((bin, b) => {
    const order = (i: number) => (kind(i, rule, k) ? 0 : 1);
    bin.sort((x, y) => order(x) - order(y) || x - y);
    bin.forEach((i, n) => (out[i] = { col: 2 * b + (n % 2), row: n >> 1, kind: kind(i, rule, k) }));
  });
  return out;
}

export interface Shown {
  source: string;
  text: string;
  logp: number;
  /** Tokens, the one that ends the text included. */
  tokens: number;
  blank: number;
}

export function shown(t: Texts, rule: Rule, k: number): Shown {
  const [source, blank, outputs, which] = t;
  const [packed, logp, tokens] = outputs[which[(rule === "raw" ? 0 : WIDTHS.length) + k]];
  const base = outputs[0][0] as string;
  const text = typeof packed === "string" ? packed : base.slice(0, packed[0]) + packed[2] + base.slice(base.length - packed[1]);
  return { source, text, logp, tokens, blank };
}

export const followed = data.follow as unknown as Texts;
export type { Texts };
