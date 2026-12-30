// Browser side: the slider moves the cut.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { LIMITS, NEVER } from "./model.ts";
import { cutLabel, svgInner, totalHtml } from "./render.ts";

define("session-cut", (root) => {
  const slider = part<HTMLInputElement>(root, "cut");
  const draw = eachFrame(() => {
    const cut = Number(slider.value);
    part(root, "svg").innerHTML = svgInner(cut);
    part(root, "total").innerHTML = totalHtml(cut);
    part<HTMLOutputElement>(root, "cut-label").value = cutLabel(cut);
    slider.setAttribute("aria-valuetext", cutLabel(cut));
  });
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  return {
    /** A limit, or "never". */
    apply(limit) {
      slider.value = String(limit === "never" ? NEVER : LIMITS.indexOf(Number(limit)));
      draw();
    },
  };
});
