import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { sentence, svg } from "./render.ts";

define("frame-rows", (root) => {
  const slider = part<HTMLInputElement>(root, "slider");
  const lose = part(root, "lose");
  let lost = false;
  const draw = eachFrame(() => {
    const width = Number(slider.value);
    part(root, "rows").innerHTML = svg(width, lost);
    part(root, "width").textContent = slider.value;
    part(root, "say").textContent = sentence(width, lost);
    lose.setAttribute("aria-pressed", String(lost));
  });
  enable(root);
  slider.addEventListener("input", draw);
  lose.addEventListener("click", () => {
    lost = !lost;
    draw();
  });
  return {
    /** "27" or "27 lost" */
    apply(state) {
      slider.value = state.split(" ")[0];
      lost = state.endsWith("lost");
      draw();
    },
  };
});
