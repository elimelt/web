// Browser side: two pairs of rules, and a start point to drag or to move with
// the arrow keys.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { LINK, type Down, type Up } from "./model.ts";
import { FIRST, SIZE, resultHtml, walkSvg, type State } from "./render.ts";

define("tcp-two-senders", (root) => {
  const svg = root.querySelector<SVGSVGElement>('[data-part="svg"]')!;
  const layer = root.querySelector<SVGGElement>('[data-part="walk"]')!;
  const state: State = { ...FIRST };
  let dragging = false;

  const draw = eachFrame(() => {
    layer.innerHTML = walkSvg(state);
    part(root, "result").innerHTML = resultHtml(state);
    svg.setAttribute("aria-label", `Sender A starts at ${Math.round(state.start[0])}, sender B at ${Math.round(state.start[1])}. Arrow keys move the start.`);
    for (const el of root.querySelectorAll<HTMLInputElement>("input")) el.checked = el.value === state.up || el.value === state.down;
  });
  const move = (a: number, b: number) => {
    const clamp = (v: number) => Math.max(1, Math.min(LINK - 2, v));
    state.start = [clamp(a), clamp(b)];
    // Together no more than the link carries.
    const over = state.start[0] + state.start[1] - LINK;
    if (over > 0) state.start = [Math.max(1, state.start[0] - over / 2), Math.max(1, state.start[1] - over / 2)];
    draw();
  };
  const at = (event: PointerEvent) => {
    const box = svg.getBoundingClientRect();
    const v = svg.viewBox.baseVal;
    const sx = v.x + ((event.clientX - box.left) / box.width) * v.width;
    const sy = v.y + ((event.clientY - box.top) / box.height) * v.height;
    move((sx / SIZE) * LINK, ((SIZE - sy) / SIZE) * LINK);
  };

  svg.addEventListener("pointerdown", (event) => {
    if (!(event.target as Element).closest(".tw-start")) return;
    dragging = true;
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener("pointermove", (event) => dragging && at(event));
  for (const type of ["pointerup", "pointercancel"] as const) svg.addEventListener(type, () => (dragging = false));
  svg.addEventListener("keydown", (event) => {
    const by = ({ ArrowUp: [0, 2], ArrowDown: [0, -2], ArrowLeft: [-2, 0], ArrowRight: [2, 0] } as Record<string, number[]>)[event.key];
    if (!by) return;
    event.preventDefault();
    move(state.start[0] + by[0], state.start[1] + by[1]);
  });
  root.addEventListener("change", (event) => {
    const { value } = event.target as HTMLInputElement;
    if (value === "add" || value === "multiply") state.up = value as Up;
    else state.down = value as Down;
    draw();
  });
  svg.setAttribute("tabindex", "0");
  svg.setAttribute("role", "application");
  enable(root);
  draw();
  return {
    /** "add halve", as the radio buttons' values. */
    apply(rules) {
      [state.up, state.down] = rules.split(" ") as [Up, Down];
      draw();
    },
  };
});
