// Browser side: the slider on the square's top edge is the cut.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { cutText, squareSvg, talliesHtml } from "./render.ts";

define("dc-pairs", (root) => {
  const slider = part<HTMLInputElement>(root, "cut");
  const draw = eachFrame(() => {
    const cut = Number(slider.value);
    slider.setAttribute("aria-valuetext", cutText(cut));
    part(root, "square").innerHTML = squareSvg(cut);
    part(root, "tallies").innerHTML = talliesHtml(cut);
  });
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  return {
    apply(cut) {
      slider.value = cut;
      draw();
    },
  };
});
