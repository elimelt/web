import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SMOOTHING, walk } from "./model.ts";
import { model, rows, share, total, verdict } from "./render.ts";

define("nb-walk", (root) => {
  const review = part<HTMLTextAreaElement>(root, "review");
  const slider = part<HTMLInputElement>(root, "alpha-step");
  const draw = eachFrame(() => {
    const i = Number(slider.value);
    const { alpha } = SMOOTHING[i];
    const w = walk(model, review.value, alpha);
    part(root, "rows").innerHTML = rows(w);
    part(root, "total").innerHTML = total(w);
    part(root, "verdict").innerHTML = verdict(w);
    part(root, "alpha").textContent = alpha.toLocaleString("en-US");
    part(root, "share").textContent = share(i);
    slider.setAttribute("aria-valuetext", String(alpha));
  });
  review.addEventListener("input", draw);
  review.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });
  slider.addEventListener("input", draw);
  enable(root);
  draw();
  return {
    /** "review" or "alpha|review". */
    apply(state) {
      const [alpha, text] = state.includes("|") ? state.split("|") : ["1", state];
      slider.value = String(SMOOTHING.findIndex((s) => String(s.alpha) === alpha));
      review.value = text;
      draw();
    },
  };
});
