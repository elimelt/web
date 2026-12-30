import { define, enable, part } from "#lib/figure.ts";
import { drawing, verdict } from "./render.ts";

define("coherence-late", (root) => {
  const travel = part<HTMLInputElement>(root, "travel");
  const waits = part<HTMLInputElement>(root, "waits");
  const draw = () => {
    part(root, "draw").innerHTML = drawing(Number(travel.value), waits.checked);
    part(root, "say").innerHTML = verdict(Number(travel.value), waits.checked);
  };
  enable(root);
  draw();
  travel.addEventListener("input", draw);
  waits.addEventListener("change", draw);
  return {
    /** "6" or "6 waits" */
    apply(state) {
      const [t, w] = state.split(" ");
      travel.value = t;
      waits.checked = w === "waits";
      draw();
    },
  };
});
