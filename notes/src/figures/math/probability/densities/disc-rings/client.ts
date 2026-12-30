// Browser side: one slider, the power.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { POWER } from "./model.ts";
import { view } from "./render.ts";

define("pb-disc-rings", (root) => {
  const slider = part<HTMLInputElement>(root, "power");
  const draw = () => {
    const v = view(Number(slider.value));
    for (const [name, d] of Object.entries(v.paths)) part(root, name).setAttribute("d", d);
    part(root, "code").textContent = v.code;
    part(root, "ratio").textContent = v.ratio;
    slider.setAttribute("aria-valuetext", v.say);
  };
  const set = (power: number) => {
    slider.value = `${power}`;
    draw();
  };
  enable(root);
  slider.addEventListener("input", eachFrame(draw));
  // A reload can bring back a slider position that isn't the drawn one.
  set(POWER.start);
  return { apply: (state) => set(Number(state)) };
});
