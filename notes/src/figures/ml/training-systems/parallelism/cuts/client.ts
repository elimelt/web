// Browser side: one token count for both plots, set by either slider or by
// dragging in either plot.

import { count } from "#lib/format.ts";
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { HIGH, LINES, LOW, left, shown, top, type Show } from "./render.ts";

const CHANGED = "cut-plot-tokens";

define("cut-plot", (root) => {
  const show = root.dataset.show as Show;
  const slider = part<HTMLInputElement>(root, "tokens");
  const area = part(root, "area");

  const draw = eachFrame(() => {
    const power = Number(slider.value);
    const tokens = 2 ** power;
    slider.setAttribute("aria-valuetext", count(tokens));
    root.querySelector<HTMLOutputElement>("output")!.value = count(tokens);
    part(root, "mark").style.left = `${left(power)}%`;
    for (const line of LINES[show]) {
      const value = line.at(tokens);
      const dot = root.querySelector<HTMLElement>(`[data-dot="${line.id}"]`)!;
      dot.style.left = `${left(power)}%`;
      dot.style.top = `${top(show, value)}%`;
      root.querySelector(`[data-value="${line.id}"]`)!.textContent = shown(show, value);
    }
  });
  /** Tells both plots, this one included. */
  const set = (power: number) => document.dispatchEvent(new CustomEvent(CHANGED, { detail: power }));
  const follow = (event: PointerEvent) => {
    const box = area.getBoundingClientRect();
    const power = Math.round(LOW + ((event.clientX - box.left) / box.width) * (HIGH - LOW));
    set(Math.max(LOW, Math.min(HIGH, power)));
  };

  enable(root);
  document.addEventListener(CHANGED, (event) => {
    slider.value = String((event as CustomEvent<number>).detail);
    draw();
  });
  slider.addEventListener("input", () => set(Number(slider.value)));
  area.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    area.setPointerCapture(event.pointerId);
    follow(event);
  });
  area.addEventListener("pointermove", (event) => {
    if (area.hasPointerCapture(event.pointerId)) follow(event);
  });
  return { apply: (tokens) => set(Math.log2(Number(tokens))) };
});
