// Browser side: the slider caps how many books of a session are used.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { CAPS } from "./model.ts";
import { capLabel, svgInner, totalHtml } from "./render.ts";

define("pair-triangles", (root) => {
  const slider = part<HTMLInputElement>(root, "cap");
  const draw = eachFrame(() => {
    const cap = CAPS[Number(slider.value)];
    part(root, "svg").innerHTML = svgInner(cap);
    part(root, "total").innerHTML = totalHtml(cap);
    part<HTMLOutputElement>(root, "cap-label").value = capLabel(cap);
    slider.setAttribute("aria-valuetext", capLabel(cap));
  });
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  return {
    apply(cap) {
      slider.value = String(CAPS.indexOf(Number(cap)));
      draw();
    },
  };
});
