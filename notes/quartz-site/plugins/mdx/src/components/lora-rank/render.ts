// Build-time markup for the LoRA rank figure, a static figure drawn from the
// recorded fine-tuning runs: the full update's spectrum in both hidden layers,
// test accuracy at every rank, and the per-rank numbers as a table.

import data from "../../../../../../content/ml/training-systems/peft-and-preference-optimization-experiments/lora-rank.json";
import { accuracyChart, NBARS, rankTable, SPECTRUM_RANK, spectrumChart } from "./draw";
import type { Data } from "./model";

export function render(): string {
  const d = data as unknown as Data;
  return [
    `<figure class="lr">`,
    `<div class="lr-specs">${d.layers.map((_, l) => spectrumChart(d, l)).join("")}</div>`,
    accuracyChart(d),
    rankTable(d),
    `<figcaption>Recorded runs of the Fashion-MNIST adaptation described above, not a simulation; LoRA adapts both hidden layers at rank r. Top: singular values σᵢ / σ₁ of the update ΔW = W − W₀ that full fine-tuning makes to each hidden layer (first ${NBARS}, averaged over ${d.acc.full.length} seeds), with the first ${SPECTRUM_RANK} highlighted. Middle: test accuracy on the 5,000 test images of the second task. "Cut to rank r" is the fully fine-tuned network with each layer's update replaced by its top r singular directions, keeping its own head and biases. Table: trainable parameters (the new head included, share of full fine-tuning's ${d.params.full.toLocaleString("en-US")}), mean accuracies, and the share of each layer's ‖ΔW‖²_F in its top r directions. Means, ranges, shares and counts are computed at build time from the recorded values.</figcaption>`,
    `</figure>`,
  ].join("");
}
