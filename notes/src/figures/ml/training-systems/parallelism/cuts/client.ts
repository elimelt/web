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
  /** Kept beside the slider, which can only stand at its steps. */
  let power = Number(slider.value);

  const draw = eachFrame(() => {
    const tokens = Math.round(2 ** power);
    slider.value = String(power);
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
  const set = (to: number) => document.dispatchEvent(new CustomEvent(CHANGED, { detail: to }));
  const follow = (event: PointerEvent) => {
    const box = area.getBoundingClientRect();
    const at = Math.round(8 * (LOW + ((event.clientX - box.left) / box.width) * (HIGH - LOW))) / 8;
    set(Math.max(LOW, Math.min(HIGH, at)));
  };

  enable(root);
  document.addEventListener(CHANGED, (event) => {
    power = (event as CustomEvent<number>).detail;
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
