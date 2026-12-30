// Browser side: clicking GPUs routes a ring, one at a time.

import { define, enable, part } from "#lib/figure.ts";
import { DEALT, GPUS, GROUPED, isRing } from "../model.ts";
import { drawing, gpuLabel, result } from "./render.ts";

define("ring-route", (root) => {
  let order = [...DEALT];
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-gpu]")];
  const sizes = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const which = () => sizes.findIndex((s) => s.checked);

  const draw = () => {
    part(root, "drawing").innerHTML = drawing(order);
    part(root, "result").innerHTML = result(order, which());
    buttons.forEach((b, g) => {
      const place = order.indexOf(g);
      b.textContent = place < 0 ? "" : String(place + 1);
      b.classList.toggle("rr-open", place < 0);
      b.setAttribute("aria-label", gpuLabel(order, g));
    });
  };
  const pick = (g: number) => {
    if (isRing(order)) order = order[GPUS - 1] === g ? order.slice(0, -1) : [g];
    else if (order.at(-1) === g) order = order.slice(0, -1);
    else if (!order.includes(g)) order = [...order, g];
    draw();
  };

  enable(root);
  root.querySelector("fieldset")?.addEventListener("change", draw);
  buttons.forEach((b, g) => b.addEventListener("click", () => pick(g)));
  return {
    /** "dealt" and "grouped" set a ring, for 500 MB; "8 KB" sets the fastest one, for 8 KB. */
    apply(state) {
      sizes[state === "8 KB" ? 1 : 0].checked = true;
      order = [...(state === "dealt" ? DEALT : GROUPED)];
      draw();
    },
  };
});
