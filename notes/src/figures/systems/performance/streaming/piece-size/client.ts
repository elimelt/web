import { define, enable, part } from "#lib/figure.ts";
import { FIRST, LAST } from "./model.ts";
import { say } from "./render.ts";

define("piece-size", (root) => {
  const size = part<HTMLInputElement>(root, "size");
  const plot = part(root, "plot");
  const body = root.querySelector<HTMLElement>(".ps-body")!;

  const draw = () => {
    const s = say(Number(size.value));
    body.style.setProperty("--at", s.left);
    size.setAttribute("aria-valuetext", s.text);
    for (const k of ["piece", "calls", "time"] as const) part(root, k).textContent = s[k];
    part(root, "from").textContent = s.from && `, ${s.from}`;
  };

  // The plot can be dragged too.
  const follow = (event: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    const at = FIRST + ((event.clientX - box.left) / box.width) * (LAST - FIRST);
    size.value = String(Math.round(Math.min(LAST, Math.max(FIRST, at))));
    draw();
  };
  plot.addEventListener("pointerdown", (event) => {
    plot.setPointerCapture(event.pointerId);
    follow(event);
  });
  plot.addEventListener("pointermove", (event) => {
    if (plot.hasPointerCapture(event.pointerId)) follow(event);
  });

  size.addEventListener("input", draw);
  enable(root);

  return {
    // The size as a power of two.
    apply(state) {
      size.value = state;
      draw();
    },
  };
});
