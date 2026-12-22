// Browser side of the exit-cost figure. The dot plot is static; this enables
// the exit-rate slider and redraws the cost panel from the model as it moves.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { rateFromSlider } from "./model";
import { costParts } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ec");
  if (!figure) return () => {};
  const { input, output, part } = lookup(figure);
  const slider = input("rate");

  const draw = () => {
    const next = costParts(rateFromSlider(Number(slider.value)));
    output("rate").value = next.rate;
    part("fill").style.width = `${next.fill}%`;
    part("words").innerHTML = next.words;
  };
  const { schedule, cancel } = frameScheduler(draw);

  slider.addEventListener("input", schedule);
  enableControls(figure);
  // Back and forward navigation can restore an earlier slider position.
  draw();

  return () => {
    slider.removeEventListener("input", schedule);
    cancel();
  };
}
