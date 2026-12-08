// Build-time markup for the ranking-metrics and lambda figure: the preset
// order at the preset cutoff, computed by the same model the client runs.

import { K_OPTIONS, PRESETS, orderFromString } from "./model";
import { figureHtml } from "./view";

export interface Props {
  preset?: string;
  k?: number;
  caption?: string;
}

export function render(props: Props = {}): string {
  const key = props.preset ?? "mixed";
  const preset = PRESETS[key];
  if (!preset) throw new Error(`RankingLambdas: no preset ${key}`);
  const k = K_OPTIONS.includes(Number(props.k)) ? Number(props.k) : 5;
  return figureHtml(orderFromString(preset.order), key, k, props.caption ?? "");
}
