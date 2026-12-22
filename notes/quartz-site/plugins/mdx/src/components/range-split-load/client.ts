// Browser side of the range sharding figure: dragging a split handle moves
// it to the nearest segment boundary, a click on the key bar adds a split,
// Delete removes one, and every change redraws the columns, the range list
// and the summary from the same functions the build used.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { evenByKeys, evenByLoad, MAX_RANGES, MIN_RANGES, moveSplit, normalize, orderData, ranges, splitRange, type Order } from "./model";
import { initialState, list, nearestBoundary, summary, svg, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.range-split-load");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plot = part("plot");
  const checked = figure.querySelector<HTMLInputElement>('input[name="order"]:checked');
  let state: State = initialState((checked?.value as Order) ?? "trace");
  let drag: { k: number; pointer: number } | null = null;
  let focusK: number | null = null;

  const draw = () => {
    const rs = ranges(state.order, state.splits);
    plot.innerHTML = svg(state, rs);
    part("ranges").innerHTML = list(state, rs);
    part("even").textContent = `Place ${rs.length} ranges by`;
    part("summary").textContent = summary(state, rs);
    figure.dataset.order = state.order;
    if (focusK !== null) plot.querySelector<SVGGElement>(`.rsl-handle[data-k="${focusK}"]`)?.focus();
  };
  const frame = frameScheduler(draw);

  const setSplits = (splits: number[], k: number | null = focusK) => {
    state = { ...state, splits: normalize(state.order, splits) };
    focusK = k === null ? null : Math.min(k, state.splits.length - 1);
    frame.schedule();
  };

  const xAt = (event: PointerEvent | MouseEvent): number | null => {
    const el = plot.querySelector<SVGSVGElement>("svg");
    const p = el && svgPoint(el, event);
    return p ? p.x : null;
  };

  const onPointerDown = (event: PointerEvent) => {
    const handle = (event.target as Element).closest<SVGGElement>(".rsl-handle");
    if (!handle) return;
    event.preventDefault();
    drag = { k: Number(handle.dataset.k), pointer: event.pointerId };
    focusK = drag.k;
    handle.focus();
    plot.setPointerCapture(event.pointerId);
    figure.dataset.dragging = "true";
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const x = xAt(event);
    if (x === null) return;
    const next = moveSplit(state.order, state.splits, drag.k, nearestBoundary(state.order, x));
    if (next[drag.k] !== state.splits[drag.k]) setSplits(next, drag.k);
  };

  const endDrag = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    drag = null;
    delete figure.dataset.dragging;
    if (plot.hasPointerCapture(event.pointerId)) plot.releasePointerCapture(event.pointerId);
  };

  const onClick = (event: MouseEvent) => {
    if (!(event.target as Element).closest(".rsl-hit")) return;
    if (state.splits.length + 1 >= MAX_RANGES) return;
    const x = xAt(event);
    if (x === null) return;
    const b = nearestBoundary(state.order, x);
    if (state.splits.includes(b)) return;
    const next = normalize(state.order, [...state.splits, b]);
    setSplits(next, next.indexOf(b));
  };

  const onKey = (event: KeyboardEvent) => {
    const handle = (event.target as Element).closest<SVGGElement>(".rsl-handle");
    if (!handle) return;
    const k = Number(handle.dataset.k);
    const n = orderData(state.order).segments.length;
    const b = state.splits[k];
    let to: number | null = null;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") to = b - (event.shiftKey ? 10 : 1);
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") to = b + (event.shiftKey ? 10 : 1);
    else if (event.key === "Home") to = 1;
    else if (event.key === "End") to = n - 1;
    else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      if (state.splits.length + 1 > MIN_RANGES) setSplits(state.splits.filter((_, i) => i !== k), Math.max(0, k - 1));
      return;
    } else return;
    event.preventDefault();
    setSplits(moveSplit(state.order, state.splits, k, to), k);
  };

  const onDblClick = (event: MouseEvent) => {
    const handle = (event.target as Element).closest<SVGGElement>(".rsl-handle");
    if (!handle || state.splits.length + 1 <= MIN_RANGES) return;
    const k = Number(handle.dataset.k);
    setSplits(state.splits.filter((_, i) => i !== k), null);
  };

  const onButton = (event: MouseEvent) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button || button.disabled) return;
    const r = state.splits.length + 1;
    focusK = null;
    if (button.name === "split") {
      const next = splitRange(state.order, state.splits, Number(button.dataset.r));
      setSplits(next, null);
    } else if (button.name === "even-keys") setSplits(evenByKeys(state.order, r), null);
    else if (button.name === "even-load") setSplits(evenByLoad(state.order, r), null);
  };

  const onChange = (event: Event) => {
    const input = event.target as HTMLInputElement;
    if (input.name !== "order") return;
    const r = state.splits.length + 1;
    state = { order: input.value as Order, splits: evenByKeys(input.value as Order, r) };
    focusK = null;
    frame.schedule();
  };

  plot.addEventListener("pointerdown", onPointerDown);
  plot.addEventListener("pointermove", onPointerMove);
  plot.addEventListener("pointerup", endDrag);
  plot.addEventListener("pointercancel", endDrag);
  plot.addEventListener("click", onClick);
  plot.addEventListener("dblclick", onDblClick);
  plot.addEventListener("keydown", onKey);
  figure.addEventListener("click", onButton);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  draw();

  return () => {
    plot.removeEventListener("pointerdown", onPointerDown);
    plot.removeEventListener("pointermove", onPointerMove);
    plot.removeEventListener("pointerup", endDrag);
    plot.removeEventListener("pointercancel", endDrag);
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("dblclick", onDblClick);
    plot.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onButton);
    figure.removeEventListener("change", onChange);
    frame.cancel();
  };
}
