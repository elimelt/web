// Markup for the causal attention and KV-cache figure. The build draws the
// NumPy reference run of the default prompt (initial.json, written by
// decoder_lab.py export), so the page shows a finished figure before any script
// runs; the client then runs the model itself and redraws with view.ts.

import initial from "../../../../../../content/ml/deep-learning/decoder-only-transformers-experiments/figure/initial.json";
import { esc } from "../../shared/format";
import { MAX_PROMPT, cacheText, matrix, readout, stepLabel, type View } from "./view";

export const LAYERS = 2;
export const HEADS = 4;
export const MODEL_SRC = "/ml/deep-learning/decoder-only-transformers-experiments/figure/model.bin.gz";

export function initialView(): View {
  const chars = Array.from(initial.chars);
  return {
    chars,
    ids: initial.ids,
    P: Array.from(initial.prompt).length,
    G: initial.gen,
    next: initial.next,
    rows: initial.rows,
    top: initial.top as [number, number][][],
    step: 0,
    layer: initial.layer,
    head: initial.head,
  };
}

const group = (name: string, label: string, count: number, chosen: number) =>
  `<div class="ka-group" role="group" aria-label="${label}"><span class="ka-glabel">${label}</span>` +
  Array.from(
    { length: count },
    (_, i) => `<button type="button" name="${name}" data-v="${i}" aria-pressed="${i === chosen}" disabled>${i + 1}</button>`,
  ).join("") +
  `</div>`;

export function render(): string {
  const v = initialView();
  const caption =
    `Computed in your browser: a 2-layer, 4-head character-level decoder (d = 64, 108,352 parameters, int8 weights) trained in NumPy on tinyshakespeare. ` +
    `Rows are query positions and columns key positions; a cell's shade rises with the square root of its attention weight, and the outlined cells above the diagonal are masked. ` +
    `Rows drawn faint were computed at earlier steps and are not recomputed. The strip marks each position's cached key/value row: computed this step, or read from the cache. ` +
    `Decoding is greedy for ${v.G} steps; characters outside the model's 65-symbol alphabet are dropped.`;
  return [
    `<figure class="ka" data-src="${MODEL_SRC}">`,
    `<div class="ka-controls">`,
    `<label class="ka-prompt"><span>Prompt, up to ${MAX_PROMPT} characters</span><input type="text" name="prompt" value="${esc(initial.prompt)}" maxlength="${MAX_PROMPT}" spellcheck="false" autocomplete="off" disabled></label>`,
    `<div class="ka-pick">${group("layer", "Layer", LAYERS, v.layer)}${group("head", "Head", HEADS, v.head)}</div>`,
    `<label class="ka-slider"><span>Step <output name="step-out">${stepLabel(0)}</output></span>`,
    `<input type="range" name="step" min="0" max="${v.G}" step="1" value="0" aria-valuetext="${stepLabel(0)}" aria-label="decoding step" disabled></label>`,
    `</div>`,
    `<div class="ka-legend" aria-hidden="true"><span class="ka-key ka-key-w">attention weight</span><span class="ka-key ka-key-mask">masked</span><span class="ka-key ka-key-cur">computed this step</span><span class="ka-key ka-key-new">K, V new</span><span class="ka-key ka-key-old">K, V from cache</span></div>`,
    `<div class="ka-plot" data-part="chart">${matrix(v)}</div>`,
    `<p class="ka-note" data-part="note" aria-live="polite"></p>`,
    `<p class="ka-readout" data-part="readout" aria-live="polite">${readout(v, cacheText(null))}</p>`,
    `<figcaption>${caption}</figcaption>`,
    `</figure>`,
  ].join("");
}
