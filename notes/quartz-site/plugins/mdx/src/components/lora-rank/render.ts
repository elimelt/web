// Build-time markup for the LoRA rank figure: the whole figure at its default
// rank, drawn from the same recorded data and code the browser uses, with the
// controls disabled until the script arrives.

import data from "../../../../../../content/ml/training-systems/peft-and-preference-optimization-experiments/lora-rank.json";
import { accuracyChart, controls, DEFAULTS, readout, spectrumChart } from "./draw";
import type { Data } from "./model";

export interface Props {
  rank?: number; // initial rank, one of data.ranks
}

export function render(props: Props = {}): string {
  const d = data as unknown as Data;
  const set = { ...DEFAULTS };
  const k = props.rank === undefined ? -1 : d.ranks.indexOf(Number(props.rank));
  if (k >= 0) set.k = k;
  return [
    `<figure class="lr" data-k="${set.k}">`,
    controls(d, set),
    `<div class="lr-readout" data-part="readout" aria-live="polite">${readout(d, set)}</div>`,
    `<div data-part="spectrum">${spectrumChart(d, set)}</div>`,
    `<div data-part="acc">${accuracyChart(d, set)}</div>`,
    `<figcaption>Recorded runs of the Fashion-MNIST adaptation described above, not a simulation; LoRA adapts both hidden layers at rank r. Top: singular values of the update ΔW = W − W₀ that full fine-tuning makes to the chosen layer, averaged over ${d.acc.full.length} seeds. Bottom: test accuracy on the 5,000 test images of the second task. "Cut to rank r" is the fully fine-tuned network with each layer's update replaced by its top r singular directions, keeping its own head and biases. Your browser computes the means, ranges, norm shares and parameter counts from the recorded values.</figcaption>`,
    `</figure>`,
  ].join("");
}
