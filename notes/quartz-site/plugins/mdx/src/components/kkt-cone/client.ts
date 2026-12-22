// Browser side of the KKT cone: drag the candidate point x or the center c of
// the objective with a pointer, or move either with the arrow keys once
// focused. The point snaps onto a constraint line or the corner when close,
// so a constraint can be made exactly active.

import { frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { kkt, type Vec } from "./model";
import { clampDomain, fromPx, initialState, lamps, pointOf, svg, update, type State } from "./render";

type Handle = "x" | "c";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.kkt-cone");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plot = part("plot");
  let state: State = update(initialState());
  let dragging: Handle | null = null;
  let refocus: Handle | null = null;

  const draw = () => {
    // Redrawing replaces the handles, so keep focus on whichever one had it.
    const active = document.activeElement?.closest?.("[data-handle]");
    const keep = active && plot.contains(active) ? (active.getAttribute("data-handle") as Handle) : refocus;
    refocus = null;
    const k = kkt(state.problem, pointOf(state));
    plot.innerHTML = svg(state, k);
    part("lamps").innerHTML = lamps(state, k);
    figure.dataset.dragging = dragging ?? "";
    if (keep) plot.querySelector<SVGGElement>(`[data-handle="${keep}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const move = (h: Handle, v: Vec) => {
    const at = clampDomain(v);
    if (h === "x") state = update({ ...state, raw: at });
    else state = update({ ...state, problem: { ...state.problem, c: at }, found: false });
    schedule();
  };

  const onDown = (event: PointerEvent) => {
    const g = (event.target as Element).closest<SVGGElement>("[data-handle]");
    const el = plot.querySelector<SVGSVGElement>("svg");
    if (!el) return;
    let h: Handle;
    if (g) h = g.dataset.handle as Handle;
    else {
      // A press elsewhere on the plot moves x there.
      h = "x";
    }
    event.preventDefault();
    dragging = h;
    plot.setPointerCapture(event.pointerId);
    const pt = svgPoint(el, event);
    if (pt && !g) move("x", fromPx(pt.x, pt.y));
    refocus = h;
    schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (!dragging) return;
    const el = plot.querySelector<SVGSVGElement>("svg");
    const pt = el && svgPoint(el, event);
    if (pt) move(dragging, fromPx(pt.x, pt.y));
  };
  const onUp = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = null;
    if (plot.hasPointerCapture(event.pointerId)) plot.releasePointerCapture(event.pointerId);
    schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest<SVGGElement>("[data-handle]");
    if (!g) return;
    const step = event.shiftKey ? 0.2 : 0.05;
    const d: Record<string, Vec> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const dv = d[event.key];
    if (!dv) return;
    event.preventDefault();
    const h = g.dataset.handle as Handle;
    // Keys move the unsnapped position, so repeated presses can leave a line.
    const from = h === "x" ? state.raw : state.problem.c;
    move(h, [from[0] + dv[0], from[1] + dv[1]]);
  };

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  draw();
  return () => {
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    cancel();
  };
}
