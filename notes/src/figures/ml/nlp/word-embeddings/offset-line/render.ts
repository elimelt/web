// Markup for the analogy line: three words in a sentence, and under it the
// answers of three rules, the last of which ignores two of the words.

import { esc } from "#lib/format.ts";
import { type Embeddings, type Scored, analogy, lookupWord, neighbours } from "./model.ts";

export const START = ["man", "king", "woman"];
const DEPTH = 5;

export type Lists = { barred: Scored[]; free: Scored[]; alone: Scored[] } | { missing: string };

export function solve(e: Embeddings, words: string[]): Lists {
  const at = words.map((w) => lookupWord(e, w));
  const missing = words.find((_, i) => at[i] === undefined);
  if (missing !== undefined) return { missing };
  const [a, b, c] = at as number[];
  return {
    barred: analogy(e, a, b, c, DEPTH, true).top,
    free: analogy(e, a, b, c, DEPTH, false).top,
    alone: neighbours(e, c, DEPTH + 2).filter((s) => s.idx !== a && s.idx !== b).slice(0, DEPTH),
  };
}

export function answers(e: Embeddings, list: Scored[], words: string[]): string {
  const own = words.map((w) => w.trim().toLowerCase());
  return list
    .map((s) => {
      const w = e.words[s.idx];
      return `<li${own.includes(w) ? ' class="ol-own"' : ""}><b>${esc(w)}</b> <small>${s.cos.toFixed(2)}</small></li>`;
    })
    .join("");
}

const names = (words: string[]): string[] => words.map((w) => `<i>${esc(w.trim().toLowerCase() || "…")}</i>`);
export const sum = (words: string[]): string => {
  const [a, b, c] = names(words);
  return `${b} − ${a} + ${c}`;
};
export const alone = (words: string[]): string => names(words)[2];

export function status(l: Lists, n: number): string {
  if (!("missing" in l)) return "";
  const w = l.missing.trim();
  return w ? `“${esc(w)}” isn't among the ${n.toLocaleString("en-US")} commonest words, the only ones here.` : "Three words, please.";
}

export function render(e: Embeddings, right: { barred: number; free: number; alone: number; total: number }): string {
  const l = solve(e, START);
  if ("missing" in l) throw new Error(l.missing);
  const box = (i: number, label: string) =>
    `<input type="text" name="w${i}" value="${START[i]}" size="8" maxlength="24" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${label}" disabled>`;
  const column = (key: "barred" | "free" | "alone", head: string, rule: string) =>
    `<div class="ol-col"><p class="ol-head"><span data-part="${key}-head">${head}</span><small>${rule}</small></p><ol data-part="${key}">${answers(e, l[key], START)}</ol><p class="ol-score"><b>${right[key]}</b> of ${right.total.toLocaleString("en-US")} test questions right</p></div>`;
  return `<p class="ol-line"><span class="ol-half">${box(0, "First word")} is to ${box(1, "Second word")}</span> <span class="ol-half">as ${box(2, "Third word")} is to …</span></p>
<div class="ol-cols" aria-live="polite">${column("barred", sum(START), "your three words barred")}${column("free", sum(START), "any word may answer")}${column("alone", alone(START), "your three words barred, no arithmetic")}</div>
<p class="ol-status" data-part="status" role="status"></p>`;
}
