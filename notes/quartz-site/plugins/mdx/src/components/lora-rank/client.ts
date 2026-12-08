// Browser side of the LoRA rank figure. The build drew the default rank; the
// slider and the layer buttons redraw from the recorded data bundled here.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import data from "../../../../../../content/ml/training-systems/peft-and-preference-optimization-experiments/lora-rank.json";
import { accuracyChart, DEFAULTS, readout, spectrumChart, type Settings } from "./draw";
import type { Data } from "./model";

export function mount(root: HTMLElement): () => void {
  const fig = root.querySelector<HTMLElement>("figure.lr");
  if (!fig) return () => {};
  const d = data as unknown as Data;
  const { part, input, output } = lookup(fig);
  const slider = input("k");
  const set: Settings = { ...DEFAULTS, k: Number(fig.dataset.k ?? DEFAULTS.k) };

  const draw = () => {
    const r = d.ranks[set.k];
    output("r-out").textContent = String(r);
    slider.setAttribute("aria-valuetext", `rank ${r}`);
    part("readout").innerHTML = readout(d, set);
    part("spectrum").innerHTML = spectrumChart(d, set);
    part("acc").innerHTML = accuracyChart(d, set);
    for (const b of fig.querySelectorAll<HTMLButtonElement>("button[name=layer]")) {
      b.setAttribute("aria-pressed", String(Number(b.value) === set.layer));
    }
  };
  const frame = frameScheduler(draw);
  const onInput = () => {
    set.k = Number(slider.value);
    frame.schedule();
  };
  const onClick = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[name=layer]");
    if (!b || !fig.contains(b)) return;
    set.layer = Number(b.value);
    frame.schedule();
  };
  enableControls(fig);
  slider.addEventListener("input", onInput);
  fig.addEventListener("click", onClick);
  return () => {
    frame.cancel();
    slider.removeEventListener("input", onInput);
    fig.removeEventListener("click", onClick);
  };
}
