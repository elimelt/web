import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { said, tiles } from "./render.ts";

define("name-pages", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  const draw = eachFrame(() => {
    const step = Number(slider.value);
    part(root, "pages").innerHTML = tiles(step);
    part(root, "say").innerHTML = said(step);
    slider.setAttribute("aria-valuetext", part(root, "say").textContent!);
  });
  enable(root);
  slider.addEventListener("input", draw);
  draw();
  return {
    apply(step) {
      slider.value = step;
      draw();
    },
  };
});
