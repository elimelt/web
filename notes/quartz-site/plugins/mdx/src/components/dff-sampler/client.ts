// Browser side of the D flip-flop sampler: pressing a D cell flips it, and
// dragging paints the cells it crosses with that new value. The D row also
// takes the keyboard (arrows move a cursor, space or Enter flips, 0 and 1 set).
// Every change re-evaluates the flip-flop and redraws.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { evaluate, FIGURE, initialD } from "./model";
import { ariaFor, CW, edgeList, LAYOUTS, LEFT, svgBody } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.dff-sampler");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const svgs = [...figure.querySelectorAll<SVGSVGElement>("svg.dff-sampler-svg")];
  const cfg = FIGURE;
  let d = initialD(cfg);
  let cursor = 0;
  let showCursor = false;
  let paint: 0 | 1 | null = null;

  const draw = () => {
    const r = evaluate(d, cfg);
    for (const svg of svgs) {
      const L = LAYOUTS.find((l) => l.name === svg.dataset.layout)!;
      svg.innerHTML = svgBody(d, r, showCursor ? cursor : null, L, cfg);
      svg.setAttribute("aria-label", ariaFor(d, cursor, cfg));
    }
    part("edges").innerHTML = edgeList(r, cfg);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const cellAt = (event: PointerEvent): number | null => {
    const p = svgPoint(event.currentTarget as SVGSVGElement, event);
    if (!p) return null;
    const i = Math.floor((p.x - LEFT) / CW);
    return i >= 0 && i < cfg.cells ? i : null;
  };

  const onDown = (event: PointerEvent) => {
    const hit = (event.target as Element).closest("[data-cell]");
    if (!hit) return;
    event.preventDefault();
    const i = Number(hit.getAttribute("data-cell"));
    paint = d[i] ? 0 : 1;
    d = d.map((v, k) => (k === i ? paint! : v));
    cursor = i;
    (event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId);
    schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (paint === null) return;
    const i = cellAt(event);
    if (i === null || d[i] === paint) return;
    d = d.map((v, k) => (k === i ? paint! : v));
    cursor = i;
    schedule();
  };
  const onUp = (event: PointerEvent) => {
    if (paint === null) return;
    paint = null;
    const svg = event.currentTarget as SVGSVGElement;
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
  };

  const onKey = (event: KeyboardEvent) => {
    let handled = true;
    if (event.key === "ArrowLeft") cursor = Math.max(0, cursor - 1);
    else if (event.key === "ArrowRight") cursor = Math.min(cfg.cells - 1, cursor + 1);
    else if (event.key === "Home") cursor = 0;
    else if (event.key === "End") cursor = cfg.cells - 1;
    else if (event.key === " " || event.key === "Enter") d = d.map((v, k) => (k === cursor ? ((1 - v) as 0 | 1) : v));
    else if (event.key === "0" || event.key === "1") d = d.map((v, k) => (k === cursor ? (Number(event.key) as 0 | 1) : v));
    else handled = false;
    if (handled) {
      event.preventDefault();
      schedule();
    }
  };
  const onFocus = () => {
    showCursor = true;
    schedule();
  };
  const onBlur = () => {
    showCursor = false;
    schedule();
  };
  const onReset = () => {
    d = initialD(cfg);
    schedule();
  };

  const reset = button("reset");
  for (const svg of svgs) {
    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerup", onUp);
    svg.addEventListener("pointercancel", onUp);
    svg.addEventListener("keydown", onKey);
    svg.addEventListener("focus", onFocus);
    svg.addEventListener("blur", onBlur);
    svg.setAttribute("tabindex", "0");
    svg.removeAttribute("aria-disabled");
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
      svg.removeEventListener("focus", onFocus);
      svg.removeEventListener("blur", onBlur);
    }
    reset.removeEventListener("click", onReset);
    cancel();
  };
}
