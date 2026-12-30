// Browser side: slide CPU 2's turns with the range or by dragging its lane.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { TICKS, TURN } from "./model.ts";
import { type Step, WINDOW, at, dots, laneHtml, ratio, says, times } from "./render.ts";

define("mp-turns", (root) => {
  const range = part<HTMLInputElement>(root, "shift");
  const lane = part(root, "lane-1");
  const step = (): Step => root.querySelector<HTMLInputElement>('[name="step"]:checked')!.value as Step;
  const draw = eachFrame(() => {
    const shift = Number(range.value);
    const r = ratio(step(), shift);
    part(root, "lane-0").innerHTML = laneHtml(0, step(), shift);
    lane.innerHTML = laneHtml(1, step(), shift);
    part(root, "says").textContent = says(shift);
    range.setAttribute("aria-valuetext", `${says(shift)}, ${times(r)}`);
    part<HTMLOutputElement>(root, "ratio").value = times(r);
    part(root, "mark").style.left = `${at(r)}%`;
    part(root, "dots").innerHTML = dots(step());
  });

  let held: { x: number; shift: number } | null = null;
  lane.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    event.preventDefault();
    held = { x: event.clientX, shift: Number(range.value) };
    lane.setPointerCapture?.(event.pointerId);
  });
  lane.addEventListener("pointermove", (event) => {
    const width = lane.getBoundingClientRect().width;
    if (!held || !width) return;
    const moved = held.shift + ((event.clientX - held.x) / width) * WINDOW;
    range.value = String(((moved % (2 * TURN)) + 2 * TURN) % (2 * TURN));
    draw();
  });
  for (const end of ["pointerup", "pointercancel"]) lane.addEventListener(end, () => (held = null));

  enable(root);
  root.addEventListener("input", draw);
  draw();
  return {
    /** "1ms 4": the work between barriers and the shift in ms. */
    apply(state) {
      const [work, shift] = state.split(" ");
      root.querySelector<HTMLInputElement>(`[name="step"][value="${work}"]`)!.checked = true;
      range.value = String(Number(shift) * TICKS);
      draw();
    },
  };
});
