// Build-time markup for the pruning figure: the default view (50% per output,
// column 1), computed from the same data and model the browser uses, with the
// controls disabled until the script arrives.

import { esc } from "../../shared/format";
import layerData from "../../../../../../content/ml/serving-systems/quantization/outlier-layer.json";
import pruneData from "../../../../../../content/ml/serving-systems/sparsity-and-pruning/prune-layer.json";
import { DEFAULT_VIEW, LEGEND, competeButtons, parts } from "./draw";
import { loadLayer, loudest, type LayerData, type PruneData } from "./model";

export interface Props {
  src?: string; // URL of outlier-layer.json
}

export function render(props: Props = {}): string {
  const L = loadLayer(layerData as LayerData, pruneData as unknown as PruneData);
  const v = { ...DEFAULT_VIEW };
  const loud = loudest(L);
  const p = parts(L, v, loud, false);
  return [
    `<figure class="pl" data-src="${esc(props.src ?? "")}">`,
    `<div class="pl-compete" role="group" aria-label="Weights compete within"><span class="pl-glabel">Weights compete within</span>${competeButtons(v)}</div>`,
    `<div class="pl-plotwrap" data-part="plot">${p.plot}</div>`,
    LEGEND,
    `<div class="pl-colrow"><span class="pl-glabel">Output column</span><div class="pl-cols" role="group" aria-label="Output column; bars give the share of its weights removed by magnitude pruning and by Wanda" data-part="cols">${p.cols}</div></div>`,
    `<p class="pl-readout" data-part="readout" aria-live="polite">${p.readout}</p>`,
    `<p class="pl-sub">Output error per token, <span class="pl-k-m">magnitude</span> above <span class="pl-k-w">Wanda</span></p>`,
    `<ol class="pl-chips" data-part="chips">${p.chips}</ol>`,
    `<figcaption>Your browser prunes 16 of the 768 output columns of the feed-forward output projection (<code>wo</code>) in encoder layer 8 of Google's T5 v1.1 base (LM-adapted), the layer the quantization figure uses, and multiplies by the real inputs of 24 tokens of a held-out Go blog post. ‖x‖ is each input channel's RMS over 128 calibration windows, so Wanda's score |w|·‖x‖ is constant along lines of slope −1. A whole-layer group compares scores against a threshold computed over all 2048 × 768 weights, so its cuts are the same for every column. Drag across the plot, or use the arrow keys on the handle, to change the sparsity in steps of 5%.</figcaption>`,
    `</figure>`,
  ].join("");
}
