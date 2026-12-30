// Turns a handle on the square into an angle: by pointer, or with the arrow keys.

import { LEFT, SIZE, TOP, WIDTH, HEIGHT } from "./draw.ts";
import { clampAngle } from "./model.ts";

export function steer(svg: SVGSVGElement, handle: Element, u: number, get: () => number, set: (degrees: number) => void): void {
  let held = false;
  const turn = (event: PointerEvent) => {
    const box = svg.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = ((event.clientX - box.left) / box.width) * WIDTH;
    const y = ((event.clientY - box.top) / box.height) * HEIGHT;
    const c = u ? LEFT + SIZE - x : x - LEFT;
    const m = u ? y - TOP : TOP + SIZE - y;
    if (Math.max(c, m) < 4) return;
    set(clampAngle((Math.atan2(Math.max(m, 0), Math.max(c, 0)) * 180) / Math.PI));
  };
  handle.addEventListener("pointerdown", (e) => {
    const event = e as PointerEvent;
    held = true;
    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
    (handle as SVGGElement).focus();
  });
  handle.addEventListener("pointermove", (e) => held && turn(e as PointerEvent));
  for (const type of ["pointerup", "pointercancel"]) handle.addEventListener(type, () => (held = false));
  handle.addEventListener("keydown", (e) => {
    const key = (e as KeyboardEvent).key;
    const step = key === "ArrowUp" || key === "ArrowRight" ? 2 : key === "ArrowDown" || key === "ArrowLeft" ? -2 : 0;
    if (!step) return;
    e.preventDefault();
    set(clampAngle(get() + step));
  });
}
