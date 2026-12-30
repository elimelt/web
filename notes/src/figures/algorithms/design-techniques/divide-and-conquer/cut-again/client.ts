// Browser side: one slider sets how often the square is cut.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { cutText, plotSvg, readoutHtml, squareSvg } from "./render.ts";

define("dc-again", (root) => {
  const slider = part<HTMLInputElement>(root, "cuts");
  const draw = eachFrame(() => {
    const k = Number(slider.value);
    slider.setAttribute("aria-valuetext", cutText(k));
    part(root, "square").innerHTML = squareSvg(k);
    part(root, "plot").innerHTML = plotSvg(k);
    part(root, "readout").innerHTML = readoutHtml(k);
  });
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  return {
    apply(k) {
      slider.value = k;
      draw();
    },
  };
});
