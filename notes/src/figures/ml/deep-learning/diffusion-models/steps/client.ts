// Browser side: the slider picks one of the runs already on the page.
import { define, enable, part } from "#lib/figure.ts";

const COUNTS = [1, 2, 3, 4, 5, 7, 10, 20, 50];

define("diffusion-steps", (root) => {
  const slider = part<HTMLInputElement>(root, "which");
  const draw = () => {
    const text = `${COUNTS[Number(slider.value)]} step${slider.value === "0" ? "" : "s"}`;
    part<HTMLOutputElement>(root, "count").value = text;
    slider.setAttribute("aria-valuetext", text);
    for (const g of root.querySelectorAll("[data-run]")) g.toggleAttribute("hidden", g.getAttribute("data-run") !== slider.value);
  };
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  return {
    /** A number of steps. */
    apply(k) {
      slider.value = String(COUNTS.indexOf(Number(k)));
      draw();
    },
  };
});
