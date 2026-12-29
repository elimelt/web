import { define, part } from "#lib/figure.ts";
import { NOW } from "./model.ts";
import { countHtml, stairsHtml } from "./render.ts";

define("version-stairs", (root) => {
  const slider = part<HTMLInputElement>(root, "idle");
  const draw = () => {
    const at = Math.round(+slider.value * NOW);
    part(root, "plot").innerHTML = stairsHtml(at);
    part(root, "count").innerHTML = countHtml(at);
    part(root, "label").style.setProperty("--at", slider.value);
  };
  slider.addEventListener("input", draw);
  // The drawing itself can be dragged as well.
  const plot = part(root, "plot");
  const move = (event: PointerEvent) => {
    const r = plot.getBoundingClientRect();
    if (!r.width) return;
    slider.value = String(Math.max(0, Math.min(1, (event.clientX - r.left) / r.width)));
    draw();
  };
  plot.addEventListener("pointerdown", (event) => {
    plot.setPointerCapture(event.pointerId);
    move(event);
  });
  plot.addEventListener("pointermove", (event) => {
    if (event.buttons) move(event);
  });
  return {
    apply: (state) => {
      slider.value = state;
      draw();
    },
  };
});
