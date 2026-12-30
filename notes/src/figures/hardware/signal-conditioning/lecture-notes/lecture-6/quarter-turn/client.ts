// Browser side: drag the tip of the arrow round, or use the arrow keys on a
// range input that is seen only as the ring round the figure.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SIZE, START, pulled, spoken, turning } from "./render.ts";

define("rc-quarter-turn", (root) => {
  const input = part<HTMLInputElement>(root, "angle");
  const stage = part(root, "turning");
  let deg = START;
  const draw = eachFrame(() => (stage.innerHTML = turning(deg)));
  const set = (next: number): void => {
    deg = next;
    input.value = String(deg);
    input.setAttribute("aria-valuetext", spoken(deg));
    draw();
  };
  input.addEventListener("input", () => set(Number(input.value)));

  let held = false;
  stage.addEventListener("pointerdown", (event) => {
    if (!(event.target as Element).closest('[data-part="tip"]')) return;
    held = true;
    stage.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  stage.addEventListener("pointermove", (event) => {
    if (!held) return;
    const box = stage.querySelector("svg")!.getBoundingClientRect();
    set(pulled([((event.clientX - box.left) / box.width) * SIZE[0], ((event.clientY - box.top) / box.height) * SIZE[1]]));
  });
  for (const end of ["pointerup", "pointercancel"] as const) stage.addEventListener(end, () => (held = false));
  enable(root);
  return { apply: (what) => set(Number(what)) };
});
