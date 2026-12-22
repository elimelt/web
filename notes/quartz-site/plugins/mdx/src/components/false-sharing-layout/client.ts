// Browser side of the false-sharing layout: dragging a field (or moving it
// with the arrow keys) changes the layout, and every change runs the two-thread
// loop on the new layout and redraws both SVGs and the summary.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { move, PACKED, parseLayout, PER_LINE, simulate, type Layout } from "./model";
import { GEOMETRY, slotAt, summary, svgBody, type Geometry } from "./render";

interface Drag {
  field: number;
  x: number;
  y: number;
  target: number | null;
  svg: SVGSVGElement;
  pointer: number;
}

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.false-sharing-layout");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const svgs = [...figure.querySelectorAll<SVGSVGElement>("svg.false-sharing-layout-svg")];
  const geo = (svg: SVGSVGElement): Geometry => GEOMETRY.find((g) => g.name === svg.dataset.geometry)!;
  let layout: Layout = parseLayout(figure.dataset.layout);
  let result = simulate(layout);
  let drag: Drag | null = null;

  const draw = (focusField: number | null = null) => {
    for (const svg of svgs) {
      const g = geo(svg);
      svg.innerHTML = svgBody(g, layout, result, drag && drag.svg === svg ? drag : null);
      for (const el of svg.querySelectorAll<SVGGElement>(".false-sharing-layout-field:not(.false-sharing-layout-ghost)")) el.setAttribute("tabindex", "0");
    }
    part("summary").innerHTML = summary(result);
    if (focusField !== null) {
      for (const svg of svgs) {
        if (svg.getClientRects().length === 0) continue;
        svg.querySelector<SVGGElement>(`.false-sharing-layout-field[data-field="${focusField}"]`)?.focus();
      }
    }
  };
  const { schedule, cancel } = frameScheduler(() => draw());

  const setLayout = (next: Layout, focusField: number | null = null) => {
    if (next.join() === layout.join()) return;
    layout = next;
    result = simulate(layout);
    draw(focusField);
  };

  const onDown = (event: PointerEvent) => {
    const el = (event.target as Element).closest<SVGGElement>(".false-sharing-layout-field");
    if (!el || event.button !== 0) return;
    const svg = event.currentTarget as SVGSVGElement;
    const p = svgPoint(svg, event);
    if (!p) return;
    event.preventDefault();
    const field = Number(el.dataset.field);
    drag = { field, x: p.x, y: p.y, target: layout[field], svg, pointer: event.pointerId };
    svg.setPointerCapture(event.pointerId);
    schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const p = svgPoint(drag.svg, event);
    if (!p) return;
    drag.x = p.x;
    drag.y = p.y;
    drag.target = slotAt(geo(drag.svg), p.x, p.y);
    schedule();
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const d = drag;
    drag = null;
    if (d.svg.hasPointerCapture(d.pointer)) d.svg.releasePointerCapture(d.pointer);
    if (event.type === "pointerup" && d.target !== null) setLayout(move(layout, d.field, d.target));
    schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    const el = (event.target as Element).closest<SVGGElement>(".false-sharing-layout-field");
    if (!el) return;
    const i = Number(el.dataset.field);
    const s = layout[i];
    let to: number | null = null;
    if (event.key === "ArrowLeft" && s > 0) to = s - 1;
    else if (event.key === "ArrowRight" && s < PER_LINE * 3 - 1) to = s + 1;
    else if (event.key === "ArrowUp" && s >= PER_LINE) to = s - PER_LINE;
    else if (event.key === "ArrowDown" && s < PER_LINE * 2) to = s + PER_LINE;
    if (to === null) return;
    event.preventDefault();
    setLayout(move(layout, i, to), i);
  };

  const onReset = () => setLayout([...PACKED]);
  const reset = button("reset");
  for (const svg of svgs) {
    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerup", onUp);
    svg.addEventListener("pointercancel", onUp);
    svg.addEventListener("keydown", onKey);
  }
  reset.addEventListener("click", onReset);
  enableControls(figure);
  draw();

  return () => {
    for (const svg of svgs) {
      svg.removeEventListener("pointerdown", onDown);
      svg.removeEventListener("pointermove", onMove);
      svg.removeEventListener("pointerup", onUp);
      svg.removeEventListener("pointercancel", onUp);
      svg.removeEventListener("keydown", onKey);
    }
    reset.removeEventListener("click", onReset);
    cancel();
  };
}
