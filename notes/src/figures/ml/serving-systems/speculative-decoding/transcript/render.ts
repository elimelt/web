// Markup for the transcript: each token tinted by who supplied it, with the
// rejected guess struck through in front of the word that took its place.

import { esc } from "#lib/format.ts";
import { before, pieces } from "./model.ts";

/** A line break is a token too, so it gets a sign that can carry a tint. */
const show = (text: string): string => esc(text).replace(/\n/g, '<b class="st-nl">↵</b>');

export function render(): string {
  // Each line of the text is a block, so that on a phone the rest of a long one hangs under it.
  const lines = before.split("\n").map((l) => `<span class="st-before">${esc(l)}</span>`);
  let ended = false;
  for (const p of pieces) {
    if (ended) lines.push("");
    const rejected = p.instead === undefined ? "" : `<s>${esc(p.instead).replace(/\n/g, "↵")}</s>`;
    lines[lines.length - 1] += `${rejected}<span class="st-${p.by}">${show(p.text)}</span>`;
    ended = p.text.endsWith("\n");
  }
  return `<div class="st-text" tabindex="0" role="group" aria-label="Transcript">${lines.map((l) => `<div class="st-line">${l}</div>`).join("")}</div>
<p class="st-key"><span class="st-before">given text</span> <span class="st-draft">small model’s guess, kept</span> <span class="st-target">large model’s own, one per pass</span> <span><s>rejected guess</s> (later ones in its pass left out)</span></p>`;
}
