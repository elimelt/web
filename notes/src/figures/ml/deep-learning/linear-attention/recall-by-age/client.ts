// Browser side: the slider picks one of the measured lengths.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SETTINGS, WRITES } from "./model.ts";
import { lines, totals } from "./render.ts";

define("linear-attention-recall", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  const draw = eachFrame(() => {
    const step = Number(slider.value);
    part<HTMLOutputElement>(root, "writes").value = String(WRITES[step]);
    slider.setAttribute("aria-valuetext", `${WRITES[step]} pairs written`);
    for (const s of SETTINGS) {
      root.querySelector(`[data-part="lines-${s}"]`)!.innerHTML = lines(s, step);
      part(root, `totals-${s}`).innerHTML = totals(s, step);
    }
  });
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  return {
    apply(writes) {
      const step = WRITES.indexOf(Number(writes));
      if (step < 0) return;
      slider.value = String(step);
      draw();
    },
  };
});
