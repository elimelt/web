// Browser side: each step can be left out, and the squares are counted again.

import { define, enable, part } from "#lib/figure.ts";
import { STEPS, inputs, reach } from "./model.ts";
import { amount, paths, summary } from "./render.ts";

define("bit-mixer-reach", (root) => {
  const boxes = [...root.querySelectorAll<HTMLInputElement>("[data-step]")];
  const xs = inputs();

  const show = () => {
    const on = boxes.map((b) => b.checked);
    const shares = reach(on, xs);
    shares.forEach((share, k) => {
      const panel = root.querySelector<HTMLElement>(`[data-panel="${k}"]`)!;
      panel.classList.toggle("bm-off", !on[k]);
      const drawn = panel.querySelectorAll("path");
      paths(share).forEach((d, i) => drawn[i].setAttribute("d", d));
      panel.querySelector("[data-amount]")!.textContent = on[k] ? amount(share) : "step left out";
    });
    part(root, "summary").textContent = summary(on, shares[STEPS.length - 1]);
  };

  enable(root);
  for (const b of boxes) b.addEventListener("change", show);
  if (boxes.some((b) => !b.checked)) show();

  return {
    /** The steps in use, by number from 1: "12345" is all, "24" the two products. */
    apply(to) {
      boxes.forEach((b, k) => (b.checked = to.includes(String(k + 1))));
      show();
    },
  };
});
