// Markup of the puzzle: the letters are columns, the words are rows, and a word
// has a box in the column of each letter it uses.

import { LETTERS, WORDS, bitOf, ones, right, setting, settings, stairs, sum, uses, type Setting } from "./model.ts";

export interface View {
  words: string[];
  letters: string[];
  /** The letter in each row that no row above it uses. */
  own: Record<string, string>;
  /** Shows below each letter how many words use it. */
  counted: boolean;
}

export function view(kind: string): View {
  if (kind === "stairs") {
    const rows = stairs(WORDS);
    return { words: rows.map((r) => r.word), letters: rows.at(-1)!.letters, own: Object.fromEntries(rows.map((r) => [r.word, r.own])), counted: false };
  }
  const extra = kind === "not" || kind === "oar" ? [kind] : [];
  return { words: [...WORDS, ...extra], letters: LETTERS, own: {}, counted: extra.length > 0 };
}

const wish = (word: string): string => (bitOf(word) ? "odd" : "even");

function row(word: string, v: View, at: Setting): string {
  const ok = right(word, at);
  const boxes = v.letters
    .map((c) => (word.includes(c) ? `<i data-letter="${c}" class="fl-box${at[c] ? " fl-one" : ""}${v.own[word] === c ? " fl-own" : ""}">${c}</i>` : `<i></i>`))
    .join("");
  return `<div class="fl-row${ok ? " fl-ok" : ""}" role="img" aria-label="${word}: ${sum(word, at)} of its letters are 1, must be ${wish(word)}, ${ok ? "right" : "wrong"}"><b>${word}</b>${boxes}<span>${wish(word)}</span><em>${ok ? "✓" : "✗"}</em></div>`;
}

export function rowsHtml(v: View, at: Setting): string {
  return v.words.map((w) => row(w, v, at)).join("");
}

export function buttonsHtml(v: View, at: Setting, live = false): string {
  return `<b></b>${v.letters.map((c) => `<button type="button" data-letter="${c}" aria-pressed="${at[c] === 1}" aria-label="${c}"${live ? "" : " disabled"}><small>${c}</small>${at[c]}</button>`).join("")}<span></span><em></em>`;
}

export function countsHtml(v: View): string {
  if (!v.counted) return "";
  const n = uses(v.words);
  return `<div class="fl-row fl-counts"><b>used by</b>${v.letters.map((c) => `<i>${n[c]}</i>`).join("")}<span>words</span></div>`;
}

/** Which seventh word the third puzzle has, and the way to the other one. */
function swapHtml(kind: string): string {
  if (kind !== "not" && kind !== "oar") return "";
  return `<p class="fl-swap" role="group" aria-label="Seventh word">Seventh word ${["not", "oar"].map((w) => `<button type="button" data-word="${w}" aria-pressed="${w === kind}" disabled>${w}</button>`).join("")}</p>`;
}

const NAMES = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven"];

export function statusText(v: View, at: Setting): string {
  const ok = v.words.filter((w) => right(w, at)).length;
  if (ok < v.words.length) return `${NAMES[ok]} of ${NAMES[v.words.length].toLowerCase()} words ${ok === 1 ? "is" : "are"} right.`;
  const n = settings(v.words).length;
  return `All ${NAMES[ok].toLowerCase()} words are right. ${NAMES[n]} of the 256 settings ${n === 1 ? "does" : "do"} this.`;
}

export function render(kind: string, start = ""): string {
  const v = view(kind);
  const at = setting(start);
  return `${swapHtml(kind)}<div class="fl-grid"><div class="fl-row fl-head" data-part="buttons">${buttonsHtml(v, at)}</div><div data-part="rows">${rowsHtml(v, at)}</div><div data-part="counts">${countsHtml(v)}</div></div>
<p class="fl-status" data-part="status" aria-live="polite" data-ones="${ones(at)}">${statusText(v, at)}</p>`;
}
