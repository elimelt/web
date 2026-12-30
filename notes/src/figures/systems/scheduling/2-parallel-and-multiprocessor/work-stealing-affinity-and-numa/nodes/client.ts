// Browser side: two boxes, four runs.

import { define, enable, part } from "#lib/figure.ts";
import { drawHtml, sayHtml } from "./render.ts";

define("steal-nodes", (root) => {
  const near = part<HTMLInputElement>(root, "near");
  const start = part<HTMLInputElement>(root, "start");
  const draw = () => {
    const s = { near: near.checked, start: start.checked };
    part(root, "draw").innerHTML = drawHtml(s);
    part(root, "say").innerHTML = sayHtml(s);
  };
  enable(root);
  // A browser may restore the boxes on the way back to the page.
  if (near.checked || start.checked) draw();
  root.addEventListener("change", draw);
  return {
    apply(state) {
      near.checked = state.includes("near");
      start.checked = state.includes("start");
      draw();
    },
  };
});
