// Browser side of the working set grid: painting references on the grid,
// dragging the window bar (t) or its knob (T), choosing the policy shown and
// the LRU frame count all recompute the three policies and redraw.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { COLS, PAGES } from "./model";
import { compute, geo, initialState, svgs, tableBody, type State, type Which } from "./render";

const P = "working-set-grid";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>(`figure.${P}`);
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plot = part("plot");
  let state: State = initialState();
  let drag: null | { kind: "paint" | "bar" | "knob"; offset: number } = null;

  /** The copy of the SVG the layout shows: the phone one or the wide one. */
  const shown = (): SVGSVGElement | null =>
    [...plot.querySelectorAll<SVGSVGElement>("svg")].find((el) => el.getBoundingClientRect().width > 0) ?? null;

  const draw = () => {
    const active = document.activeElement as Element | null;
    const focusedPart = plot.contains(active) ? active?.getAttribute("data-part") : null;
    const focusedName = part("rows").contains(active) ? active?.getAttribute("name") : null;
    const c = compute(state);
    plot.innerHTML = svgs(state, c, true);
    part("rows").innerHTML = tableBody(state, c, true);
    if (focusedPart) shown()?.querySelector<SVGElement>(`[data-part="${focusedPart}"]`)?.focus({ preventScroll: true });
    if (focusedName) {
      const b = part("rows").querySelector<HTMLButtonElement>(`button[name="${focusedName}"]`);
      if (b && !b.disabled) b.focus();
      else part("rows").querySelector<HTMLButtonElement>(`button[name="${focusedName === "m-more" ? "m-less" : "m-more"}"]`)?.focus();
    }
  };
  const scheduler = frameScheduler(draw);
  const update = (next: Partial<State>) => {
    state = { ...state, ...next };
    scheduler.schedule();
  };

  const clampCol = (v: number) => Math.max(0, Math.min(COLS - 1, v));
  /** Column and page under the pointer, in the SVG's own coordinates. */
  const at = (event: PointerEvent) => {
    const el = shown();
    const pt = el && svgPoint(el, event);
    if (!pt) return null;
    const g = geo(el.classList.contains(`${P}-phone`));
    return { col: Math.floor((pt.x - g.LEFT) / g.CW), page: Math.floor((pt.y - g.GRID_TOP) / g.RH), x: pt.x, y: pt.y, g };
  };

  const paint = (col: number, page: number) => {
    if (col < 0 || col >= COLS || page < 0 || page >= PAGES.length || state.refs[col] === page) return;
    const refs = [...state.refs];
    refs[col] = page;
    update({ refs });
  };

  const onDown = (event: PointerEvent) => {
    const target = event.target as Element;
    const p = at(event);
    if (!p) return;
    if (target.closest(`.${P}-knob`)) drag = { kind: "knob", offset: 0 };
    else if (target.closest(`.${P}-bar`)) drag = { kind: "bar", offset: state.t - 1 - p.col };
    else if (p.y >= p.g.GRID_TOP && p.y < p.g.GRID_BOTTOM && p.col >= 0 && p.col < COLS) {
      drag = { kind: "paint", offset: 0 };
      paint(p.col, p.page);
    } else return;
    event.preventDefault();
    plot.setPointerCapture(event.pointerId);
  };

  const onMove = (event: PointerEvent) => {
    if (!drag) return;
    const p = at(event);
    if (!p) return;
    if (drag.kind === "paint") paint(p.col, Math.max(0, Math.min(PAGES.length - 1, p.page)));
    else if (drag.kind === "bar") {
      const t = clampCol(p.col + drag.offset) + 1;
      if (t !== state.t) update({ t });
    } else {
      // The knob sits on the window's left edge: the first time in the window is the column right of it.
      const first = Math.max(1, Math.min(state.t, Math.round((p.x - p.g.LEFT) / p.g.CW) + 1));
      const T = state.t - first + 1;
      if (T !== state.T) update({ T });
    }
  };

  const onUp = (event: PointerEvent) => {
    if (drag && plot.hasPointerCapture(event.pointerId)) plot.releasePointerCapture(event.pointerId);
    drag = null;
  };

  const onKey = (event: KeyboardEvent) => {
    const role = (event.target as Element).getAttribute?.("data-part");
    const k = event.key;
    if (role === "bar") {
      const t = k === "ArrowLeft" ? state.t - 1 : k === "ArrowRight" ? state.t + 1 : k === "Home" ? 1 : k === "End" ? COLS : NaN;
      if (Number.isNaN(t)) return;
      event.preventDefault();
      update({ t: Math.max(1, Math.min(COLS, t)) });
    } else if (role === "knob") {
      const T = k === "ArrowLeft" ? state.T + 1 : k === "ArrowRight" ? state.T - 1 : NaN;
      if (Number.isNaN(T)) return;
      event.preventDefault();
      update({ T: Math.max(1, Math.min(COLS, T)) });
    } else if (role === "cells") {
      const [c, p] = state.cursor ?? [state.t - 1, state.refs[state.t - 1]];
      const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (k in moves) {
        event.preventDefault();
        const [dc, dp] = moves[k];
        update({ cursor: [clampCol(c + dc), Math.max(0, Math.min(PAGES.length - 1, p + dp))] });
      } else if (k === " " || k === "Enter") {
        event.preventDefault();
        const refs = [...state.refs];
        refs[c] = p;
        update({ refs, cursor: [c, p] });
      }
    }
  };

  const onFocus = (event: FocusEvent) => {
    if ((event.target as Element).getAttribute?.("data-part") === "cells" && !state.cursor) update({ cursor: [state.t - 1, state.refs[state.t - 1]] });
  };
  const onBlur = (event: FocusEvent) => {
    const next = event.relatedTarget as Element | null;
    // A redraw replaces the focused element; only drop the cursor when focus leaves the grid.
    if ((event.target as Element).getAttribute?.("data-part") === "cells" && next && !next.closest?.(`.${P}-cells`)) update({ cursor: null });
  };

  const onClick = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button || button.disabled) return;
    if (button.name.startsWith("show-")) update({ show: button.name.slice(5) as Which });
    else if (button.name === "m-less") update({ m: Math.max(1, state.m - 1) });
    else if (button.name === "m-more") update({ m: Math.min(PAGES.length, state.m + 1) });
  };

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  plot.addEventListener("focusin", onFocus);
  plot.addEventListener("focusout", onBlur);
  part("rows").addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    plot.removeEventListener("focusin", onFocus);
    plot.removeEventListener("focusout", onBlur);
    part("rows").removeEventListener("click", onClick);
    scheduler.cancel();
  };
}
