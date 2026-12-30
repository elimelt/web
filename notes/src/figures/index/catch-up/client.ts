// Browser side: one slider sets how busy the server is.
import { define, enable, part } from "#lib/figure.ts";
import { frozen, lateText, moved, seconds, shape, spoken, width } from "./render.ts";

define("catch-up", (root) => {
  const slider = part<HTMLInputElement>(root, "slider");
  const draw = () => {
    const load = Number(slider.value);
    part(root, "load").textContent = `${load}%`;
    part(root, "wait").setAttribute("d", shape(load));
    part(root, "frozen").setAttribute("d", frozen(load));
    part(root, "first").hidden = !moved(load);
    part(root, "back").style.width = width(load);
    part(root, "time").textContent = seconds(load);
    part(root, "late").textContent = lateText(load);
    slider.setAttribute("aria-valuetext", spoken(load));
  };
  slider.addEventListener("input", draw);
  enable(root);
  draw();
  return {
    apply(state) {
      slider.value = state;
      draw();
    },
  };
});
