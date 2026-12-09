// Build-time markup for the negative-downsampling figure: the whole figure in
// its default state (w = 0.025, seed 1), computed with the same model the
// browser runs, controls disabled until the script arrives.

import { esc } from "../../shared/format";
import data from "../../../../../../content/ml/recommender-systems/predicting-clicks-on-ads-at-facebook-experiments/results/figure-hist.json";
import { CAPTION, figureBody } from "./draw";
import { decode, DEFAULTS, type RawData } from "./model";

export interface Props {
  base?: string;
}

export function render(props: Props = {}): string {
  const d = decode(data as RawData);
  return [
    `<figure class="ctrds" data-base="${esc(props.base ?? "")}">`,
    figureBody(d, { ...DEFAULTS }),
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
