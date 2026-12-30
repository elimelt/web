// Browser side: the slider sets how far the search has got, the box closes a corridor.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { end, searchSvg, statusHtml, type Mode } from "./search.ts";

define("key-maze-search", (root) => {
  const mode = root.dataset.mode as Mode;
  const now = part<HTMLInputElement>(root, "now");
  const gate = root.querySelector<HTMLInputElement>('[name="gate"]');
  const draw = eachFrame(() => {
    const blocked = gate?.checked ?? false;
    part(root, "svg").innerHTML = searchSvg(mode, Number(now.value), blocked);
    part(root, "status").innerHTML = statusHtml(mode, Number(now.value), blocked);
  });
  now.addEventListener("input", draw);
  gate?.addEventListener("change", () => {
    now.value = String(end(mode));
    draw();
  });
  enable(root);
  draw();
  return {
    /** A number of steps, or "wall" for the finished search with the corridor closed. */
    apply(state) {
      if (gate) gate.checked = state === "wall";
      now.value = state === "wall" ? String(end(mode)) : state;
      draw();
    },
  };
});
