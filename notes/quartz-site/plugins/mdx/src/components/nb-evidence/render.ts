// Build-time markup for the Naive Bayes evidence figure: the preset text
// scored with the preset smoothing constant, from the same counts the client
// uses.

import recorded from "../../../../../../content/ml/nlp/reading/classification-experiments/nb-figure.json";
import { buildModel, type Data } from "./model";
import { K_STEPS, PRESETS } from "./presets";
import { figureHtml } from "./view";

export interface Props {
  preset?: number;
  alpha?: number;
  caption?: string;
}

export function render(props: Props = {}): string {
  const m = buildModel(recorded as unknown as Data);
  const preset = typeof props.preset === "number" && PRESETS[props.preset] !== undefined ? props.preset : 0;
  const want = typeof props.alpha === "number" ? props.alpha : 1;
  const kIndex = K_STEPS.indexOf(want);
  if (kIndex < 0) throw new Error(`NBEvidence: alpha must be one of ${K_STEPS.join(", ")}`);
  return figureHtml(m, { preset, text: PRESETS[preset], kIndex }, props.caption ?? "");
}
