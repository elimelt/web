// Browser side: the slider sets the number of trees, the options the learning rate.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { drawing } from "./render.ts";

define("boosting-one-feature", (root) => {
  const trees = part<HTMLInputElement>(root, "trees");
  const rates = [...root.querySelectorAll<HTMLInputElement>('[name="rate"]')];
  // Radio buttons with one name form one group in a page, so each figure gets its own.
  if (root.id) for (const r of rates) r.name = `${root.id}-rate`;
  const draw = () => {
    const d = drawing(Number(trees.value), Number(rates.find((r) => r.checked)!.value));
    part(root, "shown").textContent = trees.value;
    part(root, "fit").innerHTML = d.fit;
    part(root, "errors").innerHTML = d.errors;
    part(root, "says").innerHTML = d.says;
  };
  enable(root);
  draw();
  root.addEventListener("input", eachFrame(draw));
  return {
    /** "1 0.3": trees and learning rate. */
    apply(state) {
      const [t, r] = state.split(" ");
      trees.value = t;
      for (const x of rates) x.checked = x.value === r;
      draw();
    },
  };
});
