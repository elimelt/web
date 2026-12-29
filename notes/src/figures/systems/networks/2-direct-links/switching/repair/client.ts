// Browser side: a change picks a recorded run, a step picks a moment of it.

import { define, enable, part } from "#lib/figure.ts";
import { steps, type Change } from "./model.ts";
import { barsHtml, choices, drawing, stepsHtml } from "./render.ts";

define("switching-repair", (root) => {
  let change: Change = "plug";
  let step = 1;

  const draw = (focus?: string) => {
    part(root, "changes").innerHTML = choices(change, true);
    part(root, "drawing").innerHTML = drawing(change, step);
    part(root, "steps").innerHTML = stepsHtml(change, step, true);
    part(root, "bars").innerHTML = barsHtml(change, step);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };

  enable(root);
  draw();
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.change) {
      change = b.dataset.change as Change;
      step = 0;
      draw(`[data-change="${change}"]`);
    } else if (b.dataset.step) {
      step = Number(b.dataset.step);
      draw(`[data-step="${step}"]`);
    }
  });
  return {
    /** A change and a step, such as "cut12 1". */
    apply(state) {
      const [c, i = "0"] = state.split(" ");
      change = c as Change;
      step = Math.min(Number(i), steps(change).length - 1);
      draw();
    },
    target: () => part(root, "drawing"),
  };
});
