import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { rank, rowsHtml } from "./render.ts";

define("one-packet-places", (root) => {
  const slide = part<HTMLInputElement>(root, "percentile");
  const draw = eachFrame(() => {
    const p = slide.valueAsNumber;
    part(root, "rows").innerHTML = rowsHtml(p);
    part(root, "rank").textContent = rank(p);
    slide.setAttribute("aria-valuetext", rank(p));
  });
  enable(root);
  // A reload may bring back an old position without an event.
  if (slide.value !== slide.defaultValue) draw();
  slide.addEventListener("input", draw);
  return {
    apply: (state) => {
      slide.value = state;
      draw();
    },
  };
});
