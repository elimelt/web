// Browser side of the backpropagation-through-time figure: enables the
// sliders and reruns the forward and backward passes when one moves. The
// random matrices and inputs are built once per cell.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { num } from "../../shared/format";
import { presetById, run, weights, type Cell, type Weights } from "./model";
import { chart, params, readoutText } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.bg");
  if (!figure) return () => {};
  const preset = presetById(figure.dataset.preset);
  const gated = preset.cells.length > 1;
  const { input, output, part } = lookup(figure);
  const rho = input("rho");
  const bias = gated ? input("bias") : null;
  const wts = new Map<Cell, Weights>(preset.cells.map((c) => [c, weights(c)]));

  const draw = () => {
    const r = Number(rho.value);
    const b = bias ? Number(bias.value) : preset.bias;
    output("rho-out").value = num(r, 2);
    if (bias) output("bias-out").value = num(b, 2);
    const results = preset.cells.map((c) => run(c, params(r, b), wts.get(c)));
    part("chart").innerHTML = chart(results, r, !gated);
    part("readout").innerHTML = readoutText(results, r, !gated);
  };
  const { schedule, cancel } = frameScheduler(draw);
  rho.addEventListener("input", schedule);
  bias?.addEventListener("input", schedule);
  enableControls(figure);
  // Back and forward navigation can restore earlier slider values.
  draw();
  return () => {
    rho.removeEventListener("input", schedule);
    bias?.removeEventListener("input", schedule);
    cancel();
  };
}
