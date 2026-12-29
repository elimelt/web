// Browser side: one slider sets how often the square is cut. The measured
// times appear as far as the reader has gone.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { START, cutText, plotSvg, readoutHtml, squareSvg } from "./render.ts";

define("dc-again", (root) => {
  const slider = part<HTMLInputElement>(root, "cuts");
  let seen = START;
  const draw = eachFrame(() => {
    const k = Number(slider.value);
    seen = Math.max(seen, k);
    slider.setAttribute("aria-valuetext", cutText(k));
    part(root, "square").innerHTML = squareSvg(k);
    part(root, "plot").innerHTML = plotSvg(k, seen);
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
