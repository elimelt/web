// Browser side: the slider makes the computer 1 to 10^9 times as fast.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { COSTS, items, place, reach } from "./model.ts";
import { speed, spoken } from "./render.ts";

define("faster-computer", (root) => {
  const slider = part<HTMLInputElement>(root, "power");
  const draw = eachFrame(() => {
    const k = Number(slider.value);
    part<HTMLOutputElement>(root, "speed").value = speed(k);
    slider.setAttribute("aria-valuetext", spoken(k));
    COSTS.forEach((c, i) => {
      const row = root.querySelector<HTMLElement>(`[data-row="${i}"]`)!;
      const from = place(reach(c, 0));
      const to = place(reach(c, k));
      row.querySelector(".fc-now")!.textContent = items(reach(c, k));
      row.querySelector<HTMLElement>(".fc-to")!.style.left = `${to}%`;
      row.querySelector<HTMLElement>(".fc-way")!.style.width = `${to - from}%`;
    });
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
