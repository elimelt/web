// Browser side of the sliding-window figure. Editing the input reruns the
// algorithm and redraws the chart. In the variable-size panels, pointing at a
// cell of the window grid, or moving with the arrow keys once the grid has
// focus, reads that window.

import { enableControls, frameScheduler, svgPoint } from "../../shared/dom";
import { parse, presetRun, run as runWindow, type Kind, type Run, type Window } from "./model";
import { cursorAttrs, dequeChart, dequeStats, grid, GRID, gridStats, readout, windowGrid } from "./render";

function panel(root: HTMLElement, kind: Kind): () => void {
  const one = (sel: string) => root.querySelector<HTMLElement>(sel)!;
  const seq = root.querySelector<HTMLInputElement>('input[name="seq"]')!;
  const param = root.querySelector<HTMLInputElement>('input[name="param"]');
  const form = root.querySelector<HTMLFormElement>("form")!;
  const error = one('[data-part="error"]');
  const stats = one('[data-part="stats"]');
  const plot = one(kind === "window-max" ? '[data-part="chart"]' : '[data-part="grid"]');
  const out = kind === "window-max" ? null : one('[data-part="readout"]');
  let current: Run = presetRun(kind).run;
  let cursor: Window | null = null;
  let focused = false;
  let fresh = true;

  // The chart is redrawn only when the run changes; moving the cursor moves
  // one rectangle, so the focused grid keeps its focus.
  const draw = () => {
    if (kind === "window-max") {
      plot.innerHTML = dequeChart(current);
      stats.textContent = dequeStats(current);
      return;
    }
    if (fresh) {
      plot.innerHTML = windowGrid(current);
      plot.querySelector("svg")!.tabIndex = 0;
      stats.textContent = gridStats(current);
      fresh = false;
    }
    const rect = plot.querySelector('[data-part="cursor"]')!;
    for (const [name, value] of Object.entries(cursorAttrs(current.items.length, cursor))) rect.setAttribute(name, value);
    out!.innerHTML = readout(current, cursor);
  };
  const scheduled = frameScheduler(draw);

  // Browsers restore typed text on reload and Back, so read the fields first.
  const reparse = () => {
    const parsed = parse(kind, seq.value, param ? param.value : "");
    if (!parsed.ok) {
      error.textContent = parsed.error;
      return;
    }
    error.textContent = "";
    current = runWindow(kind, parsed.items, parsed.k, parsed.t);
    cursor = null;
    fresh = true;
    scheduled.schedule();
  };
  const onInput = () => reparse();
  const onSubmit = (e: Event) => e.preventDefault();

  /** The window under the pointer, if the pointer is over a cell with l <= r. */
  const cellAt = (e: PointerEvent): Window | null => {
    const svg = plot.querySelector<SVGSVGElement>("svg");
    const p = svg && svgPoint(svg, e);
    if (!p) return null;
    const g = grid(current.items.length);
    const r = Math.floor((p.x - GRID.left) / GRID.c);
    const l = g.n - Math.floor((p.y - GRID.top) / GRID.c);
    return r >= 0 && r < g.n && l >= 0 && l <= r ? { l, r } : null;
  };
  const onMove = (e: PointerEvent) => {
    const w = cellAt(e);
    if (w?.l === cursor?.l && w?.r === cursor?.r) return;
    cursor = w;
    scheduled.schedule();
  };
  const onLeave = () => {
    if (focused) return;
    cursor = null;
    scheduled.schedule();
  };
  const onKey = (e: KeyboardEvent) => {
    const n = current.items.length;
    const w = cursor ?? { l: 0, r: 0 };
    let { l, r } = w;
    if (e.key === "ArrowRight") r += 1;
    else if (e.key === "ArrowLeft") r -= 1;
    else if (e.key === "ArrowUp") l += 1;
    else if (e.key === "ArrowDown") l -= 1;
    else if (e.key === "Home") l = r = 0;
    else if (e.key === "End") (l = 0), (r = n - 1);
    else if (e.key === "Escape") {
      cursor = null;
      scheduled.schedule();
      return;
    } else return;
    e.preventDefault();
    r = Math.max(0, Math.min(n - 1, r));
    l = Math.max(0, Math.min(r, l));
    cursor = { l, r };
    scheduled.schedule();
  };
  const onFocus = (e: FocusEvent) => {
    if (!(e.target instanceof SVGSVGElement)) return;
    focused = true;
    if (!cursor) {
      cursor = { l: 0, r: 0 };
      scheduled.schedule();
    }
  };
  const onBlur = () => {
    focused = false;
    cursor = null;
    scheduled.schedule();
  };

  root.addEventListener("input", onInput);
  form.addEventListener("submit", onSubmit);
  if (out) {
    plot.addEventListener("pointermove", onMove);
    plot.addEventListener("pointerleave", onLeave);
    plot.addEventListener("keydown", onKey);
    plot.addEventListener("focusin", onFocus);
    plot.addEventListener("focusout", onBlur);
  }
  reparse();
  return () => {
    scheduled.cancel();
    root.removeEventListener("input", onInput);
    form.removeEventListener("submit", onSubmit);
    if (out) {
      plot.removeEventListener("pointermove", onMove);
      plot.removeEventListener("pointerleave", onLeave);
      plot.removeEventListener("keydown", onKey);
      plot.removeEventListener("focusin", onFocus);
      plot.removeEventListener("focusout", onBlur);
    }
  };
}

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.swin");
  if (!figure) return () => {};
  const cleanups =
    figure.dataset.preset === "window-max"
      ? [panel(figure, "window-max")]
      : Array.from(figure.querySelectorAll<HTMLElement>(".swin-panel")).map((p) => panel(p, p.dataset.kind as Kind));
  enableControls(figure);
  return () => cleanups.forEach((c) => c());
}
