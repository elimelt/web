// Browser side: type another weight and the paths are drawn again.

import { define, enable, part } from "#lib/figure.ts";
import { WEIGHTS, weight } from "./model.ts";
import { scoreHtml, svgHtml } from "./render.ts";

define("dp-bag", (root) => {
  const inputs = [...root.querySelectorAll("input")];
  const paths = root.querySelector<SVGSVGElement>('[data-part="paths"]')!;
  let weights = [...WEIGHTS];

  const draw = () => {
    paths.innerHTML = svgHtml(weights);
    part(root, "score").innerHTML = scoreHtml(weights);
  };

  inputs.forEach((input, i) => {
    input.value = String(weights[i]);
    input.addEventListener("input", () => {
      const w = weight(input.value);
      if (w === null) return;
      weights[i] = w;
      draw();
    });
    // What can't be a weight goes back to the last one that could.
    input.addEventListener("change", () => (input.value = String(weights[i])));
  });
  enable(root);
  return {
    apply(state) {
      weights = state.split(" ").map(Number);
      inputs.forEach((input, i) => (input.value = String(weights[i])));
      draw();
    },
  };
});
