// Build-time markup for the constrained-decoding figure. It reads the same
// recorded trees the browser fetches (figure.json, written by distortion.py).

import data from "../../../../../../content/ml/serving-systems/structured-output/figure.json";
import { esc } from "../../shared/format";
import type { Tree } from "./model";
import { draw, promptLabel, type ViewState } from "./view";

export const SRC = "/ml/serving-systems/structured-output/figure.json";

export function initialState(props: Record<string, unknown>): ViewState {
  const tree = data as unknown as Tree;
  const prompt = Math.max(0, Math.min(tree.prompts.length - 1, Number(props.prompt ?? 0) || 0));
  const node = Math.max(0, Math.min(tree.text.length - 1, Number(props.node ?? 0) || 0));
  return { prompt, node };
}

export function render(props: Record<string, unknown> = {}): string {
  const tree = data as unknown as Tree;
  const st = initialState(props);
  const out = draw(tree, st);
  const prompts = tree.prompts
    .map((_, i) => `<button type="button" name="prompt" data-v="${i}" aria-pressed="${i === st.prompt}" disabled>${esc(promptLabel(tree, i))}</button>`)
    .join("");
  const caption = esc(String(props.caption ?? ""));
  return [
    `<figure class="mt" data-src="${SRC}" data-prompt="${st.prompt}" data-node="${st.node}">`,
    `<div class="mt-controls"><div class="mt-seg" role="group" aria-label="Prompt"><span class="mt-glabel">Prompt</span>${prompts}</div></div>`,
    `<div data-part="context">${out.context}</div>`,
    `<div class="mt-legend" aria-hidden="true"><span class="mt-key mt-key-m">masked decoding</span><span class="mt-key mt-key-e">exact conditioning</span></div>`,
    `<div data-part="bars">${out.bars}</div>`,
    `<div class="mt-explorer" data-part="explorer">${out.explorer}</div>`,
    `<div class="mt-readout" data-part="readout" aria-live="polite">${out.readout}</div>`,
    caption ? `<figcaption>${caption}</figcaption>` : "",
    `</figure>`,
  ].join("");
}
