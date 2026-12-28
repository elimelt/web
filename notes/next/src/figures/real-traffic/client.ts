// Browser side: the slider picks one of the recorded cache sizes.

import { define, eachFrame, enable, part } from "../../lib/figure.ts";
import data from "./data.json" with { type: "json" };
import { SIZES, barsSvg, memory, percent } from "./render.ts";

define("real-traffic", (root) => {
  const slider = part<HTMLInputElement>(root, "size-step");
  const draw = eachFrame(() => {
    const k = Number(slider.value);
    part<HTMLOutputElement>(root, "size").value = memory(SIZES[k]);
    slider.setAttribute("aria-valuetext", memory(SIZES[k]));
    data.traces.forEach((t, i) => {
      root.querySelector(`svg[data-trace="${i}"]`)!.innerHTML = barsSvg(i, k);
      part<HTMLOutputElement>(root, `share-${i}`).value = percent(t.share[k]);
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
