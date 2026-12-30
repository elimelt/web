// Browser side: the frequency comes from the cursor over the curves (an
// invisible range input) or from the triangle's corner, which can be dragged.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { CUTOFF } from "../rc.ts";
import { START, curves, fromStep, pulled, said, spoken, tidy, toStep, triangle } from "./render.ts";

define("rc-triangle", (root) => {
  const input = part<HTMLInputElement>(root, "frequency");
  const arrows = part(root, "triangle");
  let hertz = START;
  const draw = eachFrame(() => {
    arrows.innerHTML = triangle(hertz);
    part(root, "curves").innerHTML = curves(hertz);
    part(root, "sum").innerHTML = said(hertz);
  });
  const set = (next: number, fromInput = false): void => {
    hertz = next;
    if (!fromInput) input.value = String(toStep(hertz));
    input.setAttribute("aria-valuetext", spoken(hertz));
    draw();
  };
  input.addEventListener("input", () => set(fromStep(Number(input.value)), true));

  let held = false;
  const point = (event: PointerEvent): [number, number] => {
    const svg = arrows.querySelector("svg")!;
    const box = svg.getBoundingClientRect();
    const [, , w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    return [((event.clientX - box.left) / box.width) * w, ((event.clientY - box.top) / box.height) * h];
  };
  arrows.addEventListener("pointerdown", (event) => {
    if (!(event.target as Element).closest('[data-part="corner"]')) return;
    held = true;
    arrows.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  arrows.addEventListener("pointermove", (event) => {
    if (held) set(pulled(point(event)));
  });
  for (const end of ["pointerup", "pointercancel"] as const) arrows.addEventListener(end, () => (held = false));
  enable(root);
  return { apply: (what) => set(what === "cutoff" ? tidy(CUTOFF) : tidy(Number(what))) };
});
