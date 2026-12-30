// Browser side: the slider picks one of the solved assignments.

import { define, enable, part } from "#lib/figure.ts";
import { chartSvg, costHtml, plans } from "./render.ts";

define("exposure-floor", (root) => {
  const slider = part<HTMLInputElement>(root, "floor");
  const draw = () => {
    const k = Number(slider.value);
    part<HTMLOutputElement>(root, "promise").value = String(plans[k].floor);
    slider.setAttribute("aria-valuetext", `${plans[k].floor} readers`);
    root.querySelector(`[data-part="chart"]`)!.innerHTML = chartSvg(k);
    part(root, "cost").innerHTML = costHtml(k);
  };
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  return {
    apply(readers) {
      slider.value = String(plans.findIndex((p) => p.floor === Number(readers)));
      draw();
    },
  };
});
