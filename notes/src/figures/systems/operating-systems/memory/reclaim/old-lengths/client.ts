import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { RANGE, STEP, drawing, label, say, value } from "./render.ts";

define("rb-lengths", (root) => {
  const at = part<HTMLInputElement>(root, "at");
  const svg = part(root, "drawing");
  const draw = eachFrame(() => {
    const v = Number(at.value);
    svg.innerHTML = drawing(v);
    svg.setAttribute("aria-label", label(v));
    part(root, "say").innerHTML = say(v);
    at.setAttribute("aria-valuetext", value(v));
  });
  at.addEventListener("input", draw);
  enable(root);
  return {
    apply(state) {
      const v = Math.round(Number(state) / STEP) * STEP;
      at.value = String(Math.min(RANGE.max, Math.max(RANGE.min, v)));
      draw();
    },
    target: () => svg,
  };
});
