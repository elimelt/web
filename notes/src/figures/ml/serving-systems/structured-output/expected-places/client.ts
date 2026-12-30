// Browser side: the slider moves the cut and both sides are counted again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { BINS, edge } from "./model.ts";
import { probability, sidesHtml } from "./render.ts";

define("expected-places", (root) => {
  const cut = part<HTMLInputElement>(root, "cut");
  const draw = eachFrame(() => {
    const k = Number(cut.value);
    cut.setAttribute("aria-valuetext", probability(edge(k)));
    part(root, "line").style.left = `${(k / BINS) * 100}%`;
    part(root, "sides").innerHTML = sidesHtml(k);
  });
  cut.addEventListener("input", draw);
  enable(root);
  return {
    apply(k) {
      cut.value = k;
      draw();
    },
  };
});
