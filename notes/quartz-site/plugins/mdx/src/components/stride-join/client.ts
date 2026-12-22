// Browser side of the stride join figure. Clicking a lane adds an event for
// that client at the quantum under the pointer, or removes the event already
// there; each lane is also a keyboard slider whose Enter key does the same at
// its cursor. Every edit reruns the three schedulers and redraws.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { K, START, toggle } from "./model";
import { LAYOUTS, initialView, qOf, summary, svg, type Geometry } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.stride-join");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plots: [HTMLElement, Geometry][] = [
    [part("wide"), LAYOUTS.wide],
    [part("narrow"), LAYOUTS.narrow],
  ];
  const view = initialView();

  let redrawing = false;
  const draw = () => {
    redrawing = true;
    for (const [el, g] of plots) {
      const visible = el.offsetParent !== null;
      el.innerHTML = svg(g, view);
      if (visible && view.focus >= 0) el.querySelector<SVGGElement>(`.sj-lane[data-lane="${view.focus}"]`)?.focus();
    }
    part("summary").textContent = summary(view);
    redrawing = false;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const edit = (lane: number, q: number) => {
    view.toggles = toggle(view.toggles, lane, q);
    view.cursor[lane] = q;
    schedule();
  };

  // pointerdown, not click: focusing the element redraws it, and a click whose
  // press and release land on different (redrawn) elements never arrives.
  const onClick = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const lane = (event.target as Element).closest(".sj-lane");
    if (!lane) return;
    const host = (event.currentTarget as HTMLElement).querySelector<SVGSVGElement>("svg");
    const g = (event.currentTarget as HTMLElement) === plots[0][0] ? plots[0][1] : plots[1][1];
    const p = host && svgPoint(host, event);
    if (!p) return;
    const i = Number(lane.getAttribute("data-lane"));
    // Snap to an existing event within one quantum, so a click near a pin removes it.
    let q = qOf(g, p.x);
    const near = view.toggles[i].find((t) => Math.abs(t - q) <= 1);
    if (near !== undefined) q = near;
    view.focus = i;
    edit(i, q);
  };

  const onKey = (event: KeyboardEvent) => {
    const lane = (event.target as Element).closest(".sj-lane");
    if (!lane) return;
    const i = Number(lane.getAttribute("data-lane"));
    const step = event.shiftKey ? 10 : 1;
    let handled = true;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") view.cursor[i] = Math.min(K - 1, view.cursor[i] + step);
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") view.cursor[i] = Math.max(0, view.cursor[i] - step);
    else if (event.key === "Home") view.cursor[i] = 0;
    else if (event.key === "End") view.cursor[i] = K - 1;
    else if (event.key === "Enter" || event.key === " ") return (event.preventDefault(), edit(i, view.cursor[i]));
    else handled = false;
    if (handled) {
      event.preventDefault();
      schedule();
    }
  };

  const onFocus = (event: FocusEvent) => {
    const lane = (event.target as Element).closest?.(".sj-lane");
    const next = lane ? Number(lane.getAttribute("data-lane")) : -1;
    if (next !== view.focus) {
      view.focus = next;
      schedule();
    }
  };
  const onBlur = (event: FocusEvent) => {
    if (redrawing) return;
    const to = event.relatedTarget as Element | null;
    if (!to || !to.closest?.(".sj-lane")) {
      view.focus = -1;
      schedule();
    }
  };

  const onButton = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button) return;
    if (button.name === "clear") view.toggles = view.toggles.map(() => []);
    else if (button.name === "example") view.toggles = START.map((t) => t.slice());
    else return;
    schedule();
  };

  for (const [el] of plots) {
    el.addEventListener("pointerdown", onClick);
    el.addEventListener("keydown", onKey);
    el.addEventListener("focusin", onFocus);
    el.addEventListener("focusout", onBlur);
  }
  figure.addEventListener("click", onButton);
  enableControls(figure);
  draw();

  return () => {
    for (const [el] of plots) {
      el.removeEventListener("pointerdown", onClick);
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("focusin", onFocus);
      el.removeEventListener("focusout", onBlur);
    }
    figure.removeEventListener("click", onButton);
    cancel();
  };
}
