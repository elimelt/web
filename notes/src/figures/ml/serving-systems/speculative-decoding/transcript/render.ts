// Markup for the transcript: each token tinted by who supplied it, with the
// rejected guess struck through in front of the word that took its place.

import { esc } from "#lib/format.ts";
import { before, pieces } from "./model.ts";

/** A line break is a token too, so it gets a sign that can carry a tint. */
const show = (text: string): string => esc(text).replace(/\n/g, '<b class="st-nl">↵</b>\n');

export function render(): string {
  const body = pieces
    .map((p) => (p.instead === undefined ? "" : `<s>${esc(p.instead).replace(/\n/g, "↵")}</s>`) + `<span class="st-${p.by}">${show(p.text)}</span>`)
    .join("");
  return `<div class="st-text" tabindex="0" role="group" aria-label="Transcript"><span class="st-before">${esc(before)}</span>${body}</div>
<p class="st-key"><span class="st-draft">small model’s guess, kept</span> <span class="st-target">large model’s own</span> <s>guess it rejected</s></p>`;
}
