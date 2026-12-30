// Browser side: the slider picks one of the recorded cache sizes.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SIZES, TRACES } from "./model.ts";
import { memory, plot, share } from "./render.ts";

define("reuse-window", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  const draw = eachFrame(() => {
    const k = Number(slider.value);
    part<HTMLOutputElement>(root, "size").value = memory(SIZES[k]);
    slider.setAttribute("aria-valuetext", memory(SIZES[k]));
    TRACES.forEach((_, i) => {
      part(root, `plot-${i}`).innerHTML = plot(i, k);
      part<HTMLOutputElement>(root, `share-${i}`).value = share(i, k);
    });
  });
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  return {
    apply(gib) {
      slider.value = String(SIZES.indexOf(Number(gib)));
      draw();
    },
  };
});
