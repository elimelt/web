// Markup: one line of text, cut by two tokenizers that read different things.

import { count, esc } from "#lib/format.ts";
import data from "./vocab.json" with { type: "json" };
import { encode, readable, vocabulary } from "./model.ts";

export const OPENING = "Call me Ishmael.";
export const READERS = [
  { id: "book", name: "Has read Moby-Dick", vocab: vocabulary(data.book) },
  { id: "python", name: "Has read as much Python", vocab: vocabulary(data.python) },
] as const;

const visible = (s: string): string => esc(s).replace(/ /g, "<i>␣</i>").replace(/\n/g, "<i>↵</i>");

export const tokensHtml = (tokens: string[]): string => tokens.map((t) => `<span class="tr-token">${visible(readable(t))}</span>`).join("");

export const countHtml = (n: number): string => `<b>${count(n)}</b> token${n === 1 ? "" : "s"}`;

export function render(): string {
  const rows = READERS.map(({ id, name, vocab }) => {
    const tokens = encode(OPENING, vocab);
    return `<section><div class="tr-head"><h4>${name}</h4><p class="tr-count" data-part="${id}-count">${countHtml(tokens.length)}</p></div><div class="tr-tokens" data-part="${id}">${tokensHtml(tokens)}</div></section>`;
  }).join("");
  return `<input type="text" name="line" value="${esc(OPENING)}" aria-label="A line of text to cut into tokens" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="140" disabled>${rows}`;
}
