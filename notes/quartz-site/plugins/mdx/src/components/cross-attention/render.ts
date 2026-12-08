// Markup for the cross-attention figure. The build draws the NumPy reference
// run of the default source (initial.json, written by xattn_lab.py export), so
// the page shows a finished figure before any script runs; the client then
// runs the model itself and redraws with view.ts.

import initial from "../../../../../../content/ml/deep-learning/encoder-decoder-transformers-experiments/figure/initial.json";
import { esc } from "../../shared/format";
import { MAX_SRC, checkText, crossMatrix, outputText, readout, selfMatrix, stepLabel, type View } from "./view";

export const MODEL_SRC = "/ml/deep-learning/encoder-decoder-transformers-experiments/figure/model.bin.gz";

export function initialView(step = 0): View {
  return {
    chars: initial.vocab,
    src: initial.ids,
    out: initial.out,
    top: initial.top as [number, number][][],
    self: initial.self[initial.layer][initial.head],
    cross: initial.cross[initial.layer][initial.head],
    step,
    layer: initial.layer,
    head: initial.head,
  };
}

const group = (name: string, label: string, count: number, chosen: number) =>
  `<div class="xa-group" role="group" aria-label="${label}"><span class="xa-glabel">${label}</span>` +
  Array.from(
    { length: count },
    (_, i) => `<button type="button" name="${name}" data-v="${i}" aria-pressed="${i === chosen}" disabled>${i + 1}</button>`,
  ).join("") +
  `</div>`;

export function render(): string {
  // The figure opens on the last step, with every row of both maps computed.
  const v = initialView(initial.out.length);
  const last = v.out.length;
  const caption =
    `Computed in your browser: an encoder-decoder transformer with 2 encoder and 2 decoder layers, 4 heads and d = ${initial.d} ` +
    `(${initial.params.toLocaleString("en-US")} parameters, int8 weights), trained in NumPy to rewrite dates written in seven languages as ISO 8601. ` +
    `Rows are decoding steps, labelled with the character each emits (∎ is the end token). In the cross-attention panel the columns are source characters; in the causal self-attention panel they are the decoder's inputs, the start token ▸ and then its own earlier outputs. ` +
    `A cell's shade rises with the square root of its weight; outlined cells are masked. The KV strips mark key/value rows computed at the shown step or reused. ` +
    `The figure opens on the last step; step 0 is the encoder pass, before any row exists.`;
  return [
    `<figure class="xa" data-src="${MODEL_SRC}">`,
    `<div class="xa-controls">`,
    `<label class="xa-src"><span>Source date</span><input type="text" name="src" value="${esc(initial.prompt)}" maxlength="${MAX_SRC}" spellcheck="false" autocomplete="off" disabled></label>`,
    `<p class="xa-out">ISO output <output name="iso">${esc(outputText(v))}</output></p>`,
    `<div class="xa-pick">${group("layer", "Decoder layer", initial.dec, v.layer)}${group("head", "Head", initial.heads, v.head)}</div>`,
    `<label class="xa-slider"><span>Step <output name="step-out">${stepLabel(last)}</output></span>`,
    `<input type="range" name="step" min="0" max="${last}" step="1" value="${last}" aria-valuetext="${stepLabel(last)}" aria-label="decoding step" disabled></label>`,
    `</div>`,
    `<p class="xa-note" data-part="note" aria-live="polite"></p>`,
    `<div class="xa-legend" aria-hidden="true"><span class="xa-key xa-key-w">attention weight</span><span class="xa-key xa-key-mask">masked</span><span class="xa-key xa-key-cur">this step</span><span class="xa-key xa-key-new">K, V computed</span><span class="xa-key xa-key-old">K, V reused</span></div>`,
    `<div class="xa-plots"><div class="xa-panel xa-panel-cross"><p class="xa-ptitle">Cross-attention</p><div data-part="cross">${crossMatrix(v)}</div></div>`,
    `<div class="xa-panel xa-panel-self"><p class="xa-ptitle">Self-attention</p><div data-part="self">${selfMatrix(v)}</div></div></div>`,
    `<p class="xa-readout" data-part="readout" aria-live="polite">${readout(v, checkText(null))}</p>`,
    `<figcaption>${caption}</figcaption>`,
    `</figure>`,
  ].join("");
}
