// Browser side: drag a station, or focus it and use the arrow keys.

import { define, eachFrame, part } from "#lib/figure.ts";
import { H, SPOTS, START, W, judge, move, type Name } from "./model.ts";
import { SAY, drawing, share } from "./render.ts";

define("radio-reach", (root) => {
  const plane = part(root, "plane");
  let plan = START;
  let held: Name | null = null;
  let off = { x: 0, y: 0 };

  const draw = () => {
    const focus = (document.activeElement as HTMLElement | null)?.closest?.("radio-reach") === root ? document.activeElement!.getAttribute("data-node") : null;
    plane.innerHTML = drawing(plan, true);
    const say = part(root, "say");
    const c = judge(plan);
    say.className = `rr-${c}`;
    if (say.textContent !== SAY[c]) say.textContent = SAY[c];
    part(root, "share").innerHTML = share(plan);
    if (focus) plane.querySelector<SVGElement>(`[data-node="${focus}"]`)?.focus({ preventScroll: true });
  };
  const soon = eachFrame(draw);
  const point = (e: PointerEvent) => {
    const box = plane.querySelector("svg")!.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * W, y: ((e.clientY - box.top) / box.height) * H };
  };
  const nodeOf = (e: Event) => (e.target as Element).closest<SVGElement>("[data-node]");

  plane.addEventListener("pointerdown", (e) => {
    const g = nodeOf(e);
    if (!g || e.button) return;
    e.preventDefault();
    held = g.dataset.node as Name;
    const p = point(e);
    off = { x: plan[held].x - p.x, y: plan[held].y - p.y };
    plane.setPointerCapture(e.pointerId);
    g.focus({ preventScroll: true });
  });
  plane.addEventListener("pointermove", (e) => {
    if (!held) return;
    const p = point(e);
    plan = move(plan, held, { x: p.x + off.x, y: p.y + off.y });
    soon();
  });
  for (const type of ["pointerup", "pointercancel"] as const) plane.addEventListener(type, () => (held = null));
  plane.addEventListener("keydown", (e) => {
    const g = nodeOf(e);
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!g || !by) return;
    e.preventDefault();
    const k = g.dataset.node as Name;
    const step = e.shiftKey ? 2 : 8;
    plan = move(plan, k, { x: plan[k].x + by[0] * step, y: plan[k].y + by[1] * step });
    draw();
  });
  draw();
  return {
    apply(state) {
      plan = SPOTS[state] ?? START;
      draw();
    },
    target: () => plane,
  };
});
