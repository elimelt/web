// Browser side of the closest-pair figure: the reader adds, drags, moves and
// removes points, and the algorithm reruns on every change.

import { frameScheduler, instancePrefix, svgPoint } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { clampPt, closestPair, MAX_POINTS, scatter, XMAX, YMAX, type Pt } from "./model";
import { defaultSelection, fromPx, initialPoints, readout, svg } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.closest-pair-strip");
  if (!figure) return () => {};
  const plot = figure.querySelector<HTMLElement>('[data-part="plot"]')!;
  const out = figure.querySelector<HTMLElement>('[data-part="readout"]')!;
  const clip = instancePrefix("closest-pair-strip-clip");
  const seed = Number(figure.dataset.seed) || 9;
  const rand = mulberry32(seed * 7919 + 1);
  let points: Pt[] = initialPoints(seed);
  let nextId = points.length + 1;
  let res = closestPair(points);
  let selected: number | null = defaultSelection(res);
  let focusId: number | null = null;
  let drag: { id: number; pointer: number; moved: boolean; sx: number; sy: number } | null = null;

  const draw = () => {
    const keep = focusId;
    res = closestPair(points);
    plot.innerHTML = svg(points, res, selected, false, clip);
    out.innerHTML = readout(points, res);
    if (keep !== null) {
      plot.querySelector<SVGGElement>(`.closest-pair-strip-pt[data-id="${keep}"]`)?.focus({ preventScroll: true });
      focusId = keep;
    }
  };
  const frame = frameScheduler(draw);

  const at = (event: PointerEvent) => {
    const el = plot.querySelector<SVGSVGElement>("svg");
    const p = el && svgPoint(el, event);
    return p ? fromPx(p.x, p.y) : null;
  };
  const move = (id: number, x: number, y: number) => {
    const c = clampPt(x, y);
    points = points.map((p) => (p.id === id ? { ...p, ...c } : p));
    frame.schedule();
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const g = (event.target as Element).closest(".closest-pair-strip-pt");
    const pos = at(event);
    if (!pos) return;
    if (g) {
      const id = Number(g.getAttribute("data-id"));
      drag = { id, pointer: event.pointerId, moved: false, sx: event.clientX, sy: event.clientY };
      plot.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    if (!(event.target as Element).closest(".closest-pair-strip-plane, .closest-pair-strip-band, .closest-pair-strip-cell")) return;
    if (points.length >= MAX_POINTS || pos.x < 0 || pos.x > XMAX || pos.y < 0 || pos.y > YMAX) return;
    event.preventDefault();
    const p = { id: nextId++, ...clampPt(pos.x, pos.y) };
    points = [...points, p];
    selected = p.id;
    focusId = null;
    frame.schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.sx, event.clientY - drag.sy) < 3) return;
    drag.moved = true;
    selected = drag.id;
    const pos = at(event);
    if (pos) move(drag.id, pos.x, pos.y);
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    if (!drag.moved) {
      selected = drag.id;
      frame.schedule();
    }
    drag = null;
  };

  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest(".closest-pair-strip-pt");
    if (!g) return;
    const id = Number(g.getAttribute("data-id"));
    const p = points.find((q) => q.id === id);
    if (!p) return;
    const step = event.shiftKey ? 5 : 0.5;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (d[event.key]) {
      event.preventDefault();
      focusId = id;
      selected = id;
      move(id, p.x + d[event.key][0], p.y + d[event.key][1]);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      const i = points.findIndex((q) => q.id === id);
      points = points.filter((q) => q.id !== id);
      const next = points[Math.min(i, points.length - 1)];
      focusId = next ? next.id : null;
      selected = focusId;
      frame.schedule();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      focusId = id;
      selected = selected === id ? null : id;
      frame.schedule();
    }
  };
  const onFocusIn = (event: FocusEvent) => {
    const g = (event.target as Element).closest?.(".closest-pair-strip-pt");
    if (!g) return;
    const id = Number(g.getAttribute("data-id"));
    focusId = id;
    if (selected !== id) {
      selected = id;
      frame.schedule();
    }
  };
  let blurTimer = 0;
  const onFocusOut = () => {
    clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => {
      if (!plot.contains(document.activeElement)) focusId = null;
    }, 50);
  };

  const onButton = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    if (b.name === "add" && points.length < MAX_POINTS) {
      const p = { id: nextId++, ...clampPt(2 + rand() * (XMAX - 4), 2 + rand() * (YMAX - 4)) };
      points = [...points, p];
      selected = p.id;
      focusId = p.id;
    } else if (b.name === "scatter") {
      points = scatter(12, rand, nextId);
      nextId += points.length;
      selected = defaultSelection(closestPair(points));
      focusId = null;
    } else if (b.name === "clear") {
      points = [];
      selected = null;
      focusId = null;
    } else return;
    frame.schedule();
  };

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  plot.addEventListener("focusin", onFocusIn);
  plot.addEventListener("focusout", onFocusOut);
  figure.addEventListener("click", onButton);
  for (const b of figure.querySelectorAll<HTMLButtonElement>("button")) b.disabled = false;
  draw();

  return () => {
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    plot.removeEventListener("focusin", onFocusIn);
    plot.removeEventListener("focusout", onFocusOut);
    figure.removeEventListener("click", onButton);
    frame.cancel();
    clearTimeout(blurTimer);
  };
}
