import { define, enable, part } from "#lib/figure.ts";
import { rowsHtml } from "./render.ts";

define("spinlock-handover", (root) => {
  const slider = part<HTMLInputElement>(root, "waiters");
  const draw = () => {
    part(root, "count").textContent = slider.value;
    part(root, "rows").innerHTML = rowsHtml(Number(slider.value));
  };

  enable(root);
  draw();
  slider.addEventListener("input", draw);

  return {
    /** The number of waiting threads, 1 to 8. */
    apply(state) {
      slider.value = state;
      draw();
    },
    target: () => part(root, "rows"),
  };
});
