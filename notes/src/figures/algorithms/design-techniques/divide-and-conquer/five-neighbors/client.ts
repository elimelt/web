// Browser side: click a white place to add a point, drag points or move them
// with the arrow keys. A dragged point stops where it would come too close.

import { define, enable, part } from "#lib/figure.ts";
import { FULL, allowed, nearest, room, slide, type Pt } from "./model.ts";
import { S, boxSvg, statusHtml } from "./render.ts";

define("dc-box", (root) => {
  const box = part<HTMLElement>(root, "box") as unknown as SVGSVGElement;
  const add = part<HTMLButtonElement>(root, "add");
  let points: Pt[] = FULL;
  const remove = part<HTMLButtonElement>(root, "remove");
  let held = -1;
  let squares = false;

  const draw = (focus = -1) => {
    box.innerHTML = boxSvg(points, true, squares);
    box.querySelector(`[data-i="${held}"]`)?.classList.add("fn-held");
    part(root, "status").innerHTML = statusHtml(points);
    add.disabled = room(points).length === 0;
    remove.disabled = points.length === 1;
    if (focus >= 0) box.querySelector<SVGElement>(`[data-i="${focus}"]`)?.focus({ preventScroll: true });
  };
  const at = (event: PointerEvent): Pt | null => {
    const m = box.getScreenCTM();
    if (!m) return null;
    const q = new DOMPoint(event.clientX, event.clientY).matrixTransform(m.inverse());
    return { x: q.x / S - 1, y: 1 - q.y / S };
  };
  const move = (i: number, to: Pt) => {
    const others = points.filter((_, j) => j !== i);
    const p = i ? nearest(to, others) : slide(to.x, others);
    if (p) points = points.map((q, j) => (j === i ? p : q));
  };
  const index = (event: Event) => Number((event.target as Element).closest<SVGElement>("[data-i]")?.dataset.i ?? -1);

  enable(root);
  draw();
  box.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    const to = at(event);
    if (!to) return;
    let i = index(event);
    if (i < 0) {
      if (!allowed(to, points)) return;
      i = points.length;
      points = [...points, to];
    }
    event.preventDefault();
    held = i;
    box.setPointerCapture(event.pointerId);
    draw(i);
  });
  box.addEventListener("pointermove", (event) => {
    const to = held < 0 ? null : at(event);
    if (!to) return;
    move(held, to);
    draw(held);
  });
  for (const type of ["pointerup", "pointercancel"] as const) {
    box.addEventListener(type, () => {
      const i = held;
      held = -1;
      if (i >= 0) draw(i);
    });
  }
  box.addEventListener("keydown", (event) => {
    const i = index(event);
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (i < 0 || !step) return;
    event.preventDefault();
    const by = event.shiftKey ? 0.1 : 0.02;
    move(i, { x: points[i].x + step[0] * by, y: points[i].y + step[1] * by });
    draw(i);
  });
  add.addEventListener("click", () => {
    const free = room(points);
    if (free.length) points = [...points, free[0]];
    draw();
  });
  remove.addEventListener("click", () => {
    if (points.length > 1) points = points.slice(0, -1);
    draw();
  });
  return {
    apply(state) {
      points = FULL;
      squares = state === "squares";
      draw();
    },
  };
});
