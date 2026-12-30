// Browser side: the slider opens lists, the button changes the reader.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { STEPS } from "./model.ts";
import { average, drawing, readers, words } from "./render.ts";

define("rr-lists", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  let who = 0;
  const draw = eachFrame(() => {
    const at = Number(slider.value);
    slider.setAttribute("aria-valuetext", `${STEPS[at]} of 100 lists`);
    root.querySelector('[data-part="drawing"]')!.innerHTML = drawing(who, at);
    part(root, "words").innerHTML = words(who, at);
    part(root, "average").textContent = average(at);
  });
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  part(root, "another").addEventListener("click", () => {
    who = (who + 1) % readers.length;
    draw();
  });
  return {
    apply(lists) {
      slider.value = String(STEPS.indexOf(Number(lists)));
      draw();
    },
  };
});
