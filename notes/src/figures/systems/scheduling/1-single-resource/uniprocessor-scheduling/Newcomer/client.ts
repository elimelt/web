// Browser side: the slider sets C's first due date and the turns are dealt again.

import { define, enable, part } from "#lib/figure.ts";
import { dueLabel, lanesHtml, readHtml } from "./render.ts";

define("share-newcomer", (root) => {
  const first = part<HTMLInputElement>(root, "first");
  const draw = () => {
    const due = Number(first.value);
    first.setAttribute("aria-valuetext", dueLabel(due));
    part(root, "lanes").innerHTML = lanesHtml(due);
    part(root, "read").innerHTML = readHtml(due);
  };
  first.addEventListener("input", draw);
  enable(root);
  draw();
  return {
    /** A due date in sixths. */
    apply(state) {
      first.value = state;
      draw();
    },
  };
});
