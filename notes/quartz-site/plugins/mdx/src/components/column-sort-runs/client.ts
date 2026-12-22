// Browser side of the column sort-order figure: drag a header (or move it
// with the arrow keys) to change the sort key; the rows are sorted again and
// every column's runs and encoded sizes recomputed.

import { enableControls, frameScheduler } from "../../shared/dom";
import { move, type Column } from "./model";
import { DEFAULT_ORDER, grid, totals } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.column-sort-runs");
  if (!figure) return () => {};
  const wrap = figure.querySelector<HTMLElement>('[data-part="grid"]')!;
  const total = figure.querySelector<HTMLElement>('[data-part="total"]')!;
  let order: Column[] = DEFAULT_ORDER.slice();
  let dragging: Column | null = null;
  let focus: Column | null = null;
  let pointer = -1;

  const draw = () => {
    wrap.innerHTML = grid(order, dragging);
    total.innerHTML = totals(order);
    enableControls(wrap);
    if (focus) wrap.querySelector<HTMLButtonElement>(`button[value="${focus}"]`)?.focus();
    focus = null;
  };
  const frame = frameScheduler(draw);

  const headers = () => [...wrap.querySelectorAll<HTMLButtonElement>("button[name=col]")];

  const onDown = (event: PointerEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[name=col]");
    if (!b || b.disabled || event.button !== 0) return;
    event.preventDefault();
    dragging = b.value as Column;
    pointer = event.pointerId;
    wrap.setPointerCapture(event.pointerId);
    focus = dragging;
    frame.schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== pointer) return;
    const hs = headers();
    let to = -1;
    hs.forEach((h, i) => {
      const r = h.getBoundingClientRect();
      if (event.clientX >= r.left && event.clientX <= r.right) to = i;
    });
    if (to < 0) {
      const first = hs[0].getBoundingClientRect();
      to = event.clientX < first.left ? 0 : event.clientX > hs[hs.length - 1].getBoundingClientRect().right ? hs.length - 1 : -1;
    }
    const from = order.indexOf(dragging);
    if (to >= 0 && to !== from) {
      order = move(order, from, to);
      focus = dragging;
      frame.schedule();
    }
  };
  const onUp = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== pointer) return;
    if (wrap.hasPointerCapture(event.pointerId)) wrap.releasePointerCapture(event.pointerId);
    focus = dragging;
    dragging = null;
    pointer = -1;
    frame.schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[name=col]");
    if (!b) return;
    const from = order.indexOf(b.value as Column);
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: order.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (to < 0 || to >= order.length || to === from) return;
    order = move(order, from, to);
    focus = b.value as Column;
    frame.schedule();
  };

  wrap.addEventListener("pointerdown", onDown);
  wrap.addEventListener("pointermove", onMove);
  wrap.addEventListener("pointerup", onUp);
  wrap.addEventListener("pointercancel", onUp);
  wrap.addEventListener("keydown", onKey);
  enableControls(figure);
  return () => {
    wrap.removeEventListener("pointerdown", onDown);
    wrap.removeEventListener("pointermove", onMove);
    wrap.removeEventListener("pointerup", onUp);
    wrap.removeEventListener("pointercancel", onUp);
    wrap.removeEventListener("keydown", onKey);
    frame.cancel();
  };
}
