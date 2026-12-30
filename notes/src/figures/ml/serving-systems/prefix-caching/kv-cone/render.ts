// Markup for the K,V dependence figure: two prompts, and under each word of
// the second one bar per layer, blue where its K,V pair equals the first
// prompt's and orange where it doesn't. The opening state is recorded from
// the model (opening.json, checked by the test); the client recomputes it.

import { esc } from "#lib/format.ts";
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
        : `<span class="kc-word" title="${esc(c.word)}">${esc(c.word)}</span>`;
      const bars = c.same.map((s) => `<i class="${s ? "kc-same" : "kc-diff"}"></i>`).join("");
      const place = i > view.prefix ? " kc-after" : i === view.prefix && i ? " kc-stop" : "";
      return `<div class="kc-col${place}">${word}${bars}</div>`;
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
      ? "The prompts are the same, so everything can be reused."
      : view.prefix === 0
        ? "Nothing can be reused."
        : `The ${view.prefix === 1 ? "word" : `${view.prefix} words`} before the line can be reused.${same > view.prefix * LAYERS ? " The faded blue bars after it can’t." : ""}`;
  return lead;
}

export function render(): string {
  const view = opening as View;
  return `<p class="kc-prompt"><span class="kc-tag">First prompt</span><span class="kc-text">${esc(FIRST)}</span><span class="kc-next">${FIRST_NEXT}</span></p>
<label class="kc-prompt"><span class="kc-tag">Next prompt</span><textarea name="prompt" aria-label="Next prompt" rows="1" maxlength="${LIMIT}" spellcheck="false" autocomplete="off" disabled>${esc(OPENING)}</textarea><span class="kc-next" data-part="next">${esc(view.next.word)}</span></label>
<div class="kc-grid" data-part="grid">${columnsHtml(view, false)}</div>
<p class="kc-key"><i class="kc-same"></i> same K,V as in the first prompt <i class="kc-diff"></i> different <span>Click an underlined word to swap it, or type a prompt.</span></p>
<p class="kc-readout" data-part="readout" aria-live="polite">${readout(view)}</p>`;
}
