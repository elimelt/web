// Browser side: pointing anywhere on the plot, or the range input for the
// keyboard, asks for the percentile at that place.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { type Ruler, askAt, askFor } from "./model.ts";
import { draw, spoken } from "./render.ts";

define("quantile-rulers", (root) => {
  const plot = part(root, "plot");
  const slider = part<HTMLInputElement>(root, "question");
  const show = eachFrame(() => {
    const d = draw(Number(slider.value));
    plot.style.setProperty("--x", d.x);
    plot.style.setProperty("--back", d.back);
    part(root, "ask").textContent = d.ask;
    slider.setAttribute("aria-valuetext", spoken(d));
    for (const r of ["position", "value"] as Ruler[]) {
      const now = d.rulers[r];
      root.querySelectorAll(`[data-ruler="${r}"] i`).forEach((m, i) => m.classList.toggle("on", i === now.mark));
      Object.assign(part(root, `${r}-miss`).style, { left: now.from, width: now.width });
      part(root, `${r}-answer`).textContent = now.answer;
      part(root, `${r}-in-value`).textContent = now.inValue;
      part(root, `${r}-in-position`).textContent = now.inPosition;
    }
  });
  const ask = (i: number) => {
    slider.value = String(i);
    show();
  };
  const point = (e: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    ask(askAt((e.clientX - box.left) / box.width));
  };
  let held = false;
  plot.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    held = true;
    plot.setPointerCapture(e.pointerId);
    slider.focus({ preventScroll: true });
    e.preventDefault();
    point(e);
  });
  plot.addEventListener("pointermove", (e) => held && point(e));
  for (const end of ["pointerup", "pointercancel"] as const) plot.addEventListener(end, () => (held = false));
  slider.addEventListener("input", show);
  enable(root);
  show();
  return { apply: (p) => ask(askFor(Number(p))) };
});
