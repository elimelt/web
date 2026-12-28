// Markup for the K,V dependence figure: two prompts, and under each word of
// the second one bar per layer, blue where its K,V pair equals the first
// prompt's and orange where it doesn't. The opening state is recorded from
// the model (opening.json, checked by the test); the client recomputes it.

import { esc } from "../../lib/format.ts";
import { FIRST, LIMIT, OPENING, SWAPS, type View } from "./model.ts";
import opening from "./opening.json" with { type: "json" };

const LAYERS = 5;
/** What the model says after the first prompt. */
const FIRST_NEXT = "sad";

export function columnsHtml(view: View, live: boolean): string {
  const cols = view.columns
    .map((c, i) => {
      const swap = SWAPS[c.word];
      const word = swap
        ? `<button type="button" class="kc-word" name="word" value="${i}" title="Change to ${esc(swap)}"${live ? "" : " disabled"}>${esc(c.word)}</button>`
        : `<span class="kc-word">${esc(c.word)}</span>`;
      const bars = c.same.map((s) => `<i class="${s ? "kc-same" : "kc-diff"}"></i>`).join("");
      return `<div class="kc-col">${word}${bars}</div>`;
    })
    .join("");
  const axis = `<div class="kc-col kc-axis" aria-hidden="true"><span class="kc-word">layer</span>${Array.from({ length: LAYERS }, (_, l) => `<b>${l + 1}</b>`).join("")}</div>`;
  return axis + cols;
}

export function readout(view: View): string {
  const n = view.columns.length;
  const same = view.columns.reduce((s, c) => s + c.same.filter(Boolean).length, 0);
  const lead =
    view.prefix === n
      ? "The prompts are the same, so every pair can be reused."
      : view.prefix === 0
        ? "No word keeps all of its pairs."
        : `The first ${view.prefix} word${view.prefix === 1 ? " keeps its" : "s keep all their"} pairs. ${same - view.prefix * LAYERS} of the ${(n - view.prefix) * LAYERS} after that survive.`;
  return lead;
}

export function render(): string {
  const view = opening as View;
  return `<p class="kc-prompt"><span class="kc-tag">Already run</span><span class="kc-text">${esc(FIRST)}</span><span class="kc-next">${FIRST_NEXT}</span></p>
<label class="kc-prompt"><span class="kc-tag">New prompt</span><input type="text" name="prompt" value="${esc(OPENING)}" maxlength="${LIMIT}" spellcheck="false" autocomplete="off" disabled><span class="kc-next" data-part="next">${esc(view.next.word)}</span></label>
<div class="kc-grid" data-part="grid">${columnsHtml(view, false)}</div>
<p class="kc-readout" data-part="readout" aria-live="polite">${readout(view)}</p>
<p class="kc-key"><i class="kc-same"></i> same K,V as before <i class="kc-diff"></i> different</p>`;
}
