// Dragging an event with a pointer or the arrow keys, shared by the two
// figures that show the run.

import { slide, type Pos } from "./model.ts";
import { FRAMES, unpx } from "./draw.ts";

export interface Drag { pos: Pos; was: Pos; held: string }

export function dragging(root: HTMLElement, state: Drag, draw: () => void): void {
  let pointer: { id: number; svg: SVGSVGElement } | null = null;
  const event = (e: Event) => (e.target as Element).closest<SVGGElement>(".or-event");
  const focus = (svg: Element, id: string) => svg.querySelector<SVGGElement>(`.or-event[data-id="${id}"]`)?.focus({ preventScroll: true });
  const hold = (id: string) => {
    state.held = id;
    state.was = state.pos;
  };

  // Events pushed together share their touch areas; take the one whose centre is nearest.
  const nearest = (svg: SVGSVGElement, e: PointerEvent) => {
    let [best, least] = [undefined as string | undefined, Infinity];
    for (const g of svg.querySelectorAll<SVGGElement>(".or-event")) {
      const b = g.querySelector(".or-dot")!.getBoundingClientRect();
      const d = b.width ? Math.hypot(b.x + b.width / 2 - e.clientX, b.y + b.height / 2 - e.clientY) : Infinity;
      if (d < least) [best, least] = [g.dataset.id, d];
    }
    return best;
  };

  root.addEventListener("pointerdown", (e) => {
    const el = event(e);
    if (!el || e.button) return;
    e.preventDefault();
    const svg = el.ownerSVGElement!;
    pointer = { id: e.pointerId, svg };
    svg.setPointerCapture(e.pointerId);
    hold(nearest(svg, e) ?? el.dataset.id!);
    draw();
    focus(svg, state.held);
  });
  root.addEventListener("pointermove", (e) => {
    if (!pointer || e.pointerId !== pointer.id) return;
    const box = pointer.svg.getBoundingClientRect();
    const f = FRAMES[pointer.svg.dataset.frame as "page" | "phone"];
    // Always from where things stood when the event was picked up, so moving back undoes.
    state.pos = slide(state.was, state.held, unpx(f, ((e.clientX - box.left) / box.width) * f.w));
    draw();
  });
  const up = () => (pointer = null);
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", up);
  root.addEventListener("focusin", (e) => {
    const id = event(e)?.dataset.id;
    if (!id || id === state.held) return;
    hold(id);
    draw();
  });
  root.addEventListener("keydown", (e) => {
    const el = event(e);
    const step = { ArrowLeft: -0.04, ArrowDown: -0.04, ArrowRight: 0.04, ArrowUp: 0.04, Home: -2, End: 2 }[e.key];
    if (!el || !step) return;
    e.preventDefault();
    state.pos = slide(state.was, state.held, state.pos[state.held] + step);
    draw();
  });
}

/** Redraws one svg's changing part without losing the keyboard's place. */
export function redraw(root: HTMLElement, frame: "page" | "phone", html: string): void {
  const svg = root.querySelector<SVGSVGElement>(`svg[data-frame="${frame}"]`)!;
  const at = document.activeElement;
  const back = at && svg.contains(at) ? (at as SVGElement).dataset : null;
  svg.innerHTML = html;
  const again = back?.id ? `[data-id="${back.id}"]` : back?.to ? `[data-to="${back.to}"]` : null;
  if (again) svg.querySelector<SVGElement>(again)?.focus({ preventScroll: true });
}
