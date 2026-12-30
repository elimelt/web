// Browser side: a press on a set takes it or gives it back.

import { define, part } from "#lib/figure.ts";
import { SETS, STATES, press, run, sentence } from "./model.ts";
import { grid } from "./render.ts";

define("cover-rows", (root) => {
  let order = STATES.greedy;
  const draw = () => {
    part(root, "grid").innerHTML = grid(order, true);
    part(root, "say").textContent = sentence(run(SETS, order));
  };
  root.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-set]");
    if (!button) return;
    order = press(SETS, order, Number(button.dataset.set));
    draw();
    root.querySelector<HTMLElement>(`[data-set="${button.dataset.set}"]`)?.focus();
  });
  draw();
  return {
    apply(state) {
      if (!STATES[state]) return;
      order = STATES[state];
      draw();
    },
  };
});
