// Browser side: the loss scale moves the histogram.

import { count } from "#lib/format.ts";
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { bars, key, verdict } from "./render.ts";

define("mixed-precision-scale", (root) => {
  const power = part<HTMLInputElement>(root, "power");
  const draw = () => {
    const k = Number(power.value);
    const scale = count(2 ** k);
    part<HTMLOutputElement>(root, "scale").value = scale;
    power.setAttribute("aria-valuetext", scale);
    part(root, "bars").innerHTML = bars(k);
    part(root, "key").innerHTML = key(k);
    part(root, "say").textContent = verdict(k);
  };
  enable(root);
  draw();
  power.addEventListener("input", eachFrame(draw));
  return {
    /** The scale's power of two. */
    apply(state) {
      power.value = state;
      draw();
    },
  };
});
