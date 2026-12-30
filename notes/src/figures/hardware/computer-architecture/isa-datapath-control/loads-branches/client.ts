import { define, enable, part } from "#lib/figure.ts";
import { plot, summary } from "./render.ts";

define("isa-loads-branches", (root) => {
  const slider = part<HTMLInputElement>(root, "register");
  const draw = () => {
    const ps = Number(slider.value);
    part(root, "plot").innerHTML = plot(ps);
    part(root, "summary").innerHTML = summary(ps);
    part(root, "value").textContent = `${ps} ps`;
  };
  slider.addEventListener("input", draw);
  enable(root);
  return {
    apply(state) {
      slider.value = state;
      draw();
    },
  };
});
