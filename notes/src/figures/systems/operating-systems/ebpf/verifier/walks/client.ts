// Browser side: the slider changes how many bytes the program tests.

import { define, enable, part } from "#lib/figure.ts";
import { SIZES, processed, type Last } from "./model.ts";
import { drawing, sizeWords } from "./render.ts";

define("verifier-walks", (root) => {
  const slider = part<HTMLInputElement>(root, "k");
  const draw = () => {
    const k = Number(slider.value);
    for (const last of ["store", "index"] as Last[]) {
      part(root, last).innerHTML = drawing(k, last);
      part(root, `${last}-n`).textContent = String(processed(k, last));
    }
    part(root, "size").textContent = sizeWords(k);
    slider.setAttribute("aria-valuetext", sizeWords(k));
  };
  enable(root);
  slider.addEventListener("input", draw);
  return {
    apply(state) {
      if (SIZES.includes(Number(state))) slider.value = state;
      draw();
    },
  };
});
