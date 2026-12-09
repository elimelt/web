// Build-time markup for the two-tower logQ figure: the whole figure in its
// default state, computed with the same model the browser runs, controls
// disabled until the script arrives.

import { esc } from "../../shared/format";
import data from "../../../../../../content/ml/recommender-systems/two-tower-retrieval-experiments/twotower-figure.json";
import { CAPTION, figureBody } from "./draw";
import { decode, DEFAULTS, type RawData } from "./model";

export interface Props {
  base?: string;
}

export function render(props: Props = {}): string {
  const d = decode(data as RawData);
  return [
    `<figure class="twtw" data-base="${esc(props.base ?? "")}">`,
    figureBody(d, { ...DEFAULTS }),
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
