// Browser side: two menus pick one of the recorded settings.

import { define, part } from "#lib/figure.ts";
import { find, gridHtml } from "./render.ts";

define("when-blind", (root) => {
  const size = part<HTMLSelectElement>(root, "size");
  const rate = part<HTMLSelectElement>(root, "rate");
  const draw = () => {
    part(root, "grid").innerHTML = gridHtml(find(Number(rate.value), Number(size.value)));
  };
  size.disabled = rate.disabled = false;
  draw();
  size.addEventListener("change", draw);
  rate.addEventListener("change", draw);
  return {
    /** "0.01 20000": exploration rate and rows. */
    apply(state) {
      [rate.value, size.value] = state.split(" ");
      draw();
    },
  };
});
