// Browser side of the CIDR aggregation figure. The reader paints blocks on
// the grid itself with the chosen customer (click, drag, or arrow keys and
// Enter), and marks customers multihomed; every change recomputes the
// default-free-zone routes and the provider's own table.

import { enableControls, frameScheduler } from "../../shared/dom";
import { analyze, NONE } from "./model";
import { grid, initialState, routes, summary } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.cidr-aggregate");
  if (!figure) return () => {};
  const part = (n: string) => figure.querySelector<HTMLElement>(`[data-part="${n}"]`)!;
  const gridEl = part("grid");
  const routesEl = part("routes");
  const summaryEl = part("summary");
  const s = initialState();
  let refocus = false;
  let painting: number | null = null;
  let open = false;

  const draw = () => {
    const r = analyze(s.labels, s.multihomed);
    gridEl.innerHTML = grid(s, r);
    open = routesEl.querySelector("details")?.open ?? open;
    routesEl.innerHTML = routes(s, r);
    if (open) routesEl.querySelector("details")!.open = true;
    summaryEl.textContent = summary(s, r);
    for (const el of figure.querySelectorAll<HTMLElement>("[data-count]")) {
      el.textContent = `${s.labels.filter((l) => l === Number(el.dataset.count)).length} × /24`;
    }
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="brush"]')) {
      b.setAttribute("aria-pressed", String(Number(b.value) === s.brush));
    }
    if (refocus) {
      gridEl.querySelector<SVGGElement>(`[data-cell="${s.focus}"]`)?.focus();
      refocus = false;
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  const cellOf = (el: Element | null): number | null => {
    const g = el?.closest?.<SVGGElement>(".cidr-aggregate-cell");
    return g ? Number(g.dataset.cell) : null;
  };
  /** Clicking a block already given to the chosen customer frees it; otherwise it takes the brush. */
  const actionFor = (cell: number) => (s.brush !== NONE && s.labels[cell] === s.brush ? NONE : s.brush);
  const apply = (cell: number, label: number) => {
    if (s.labels[cell] === label) return;
    s.labels[cell] = label;
    schedule();
  };

  // A touch on the grid may be the start of a page scroll, so touch paints
  // on tap (the click that follows) and only a mouse or pen paints by dragging.
  let touched = false;
  const onDown = (event: PointerEvent) => {
    touched = event.pointerType === "touch";
    const cell = cellOf(event.target as Element);
    if (touched || cell === null || event.button !== 0) return;
    event.preventDefault();
    painting = actionFor(cell);
    s.focus = cell;
    refocus = true;
    apply(cell, painting);
    schedule();
    gridEl.setPointerCapture(event.pointerId);
  };
  const onMove = (event: PointerEvent) => {
    if (painting === null) return;
    const cell = cellOf(document.elementFromPoint(event.clientX, event.clientY));
    if (cell !== null) apply(cell, painting);
  };
  const onUp = () => {
    painting = null;
  };

  const onKey = (event: KeyboardEvent) => {
    const cell = cellOf(event.target as Element);
    if (cell === null) return;
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8, Home: -(cell & 7), End: 7 - (cell & 7) };
    if (event.key in moves) {
      const next = cell + moves[event.key];
      if (next < 0 || next > 63 || (Math.abs(moves[event.key]) === 1 && next >> 3 !== cell >> 3)) return;
      event.preventDefault();
      // Roving tab stop: move it without a redraw, so fast key repeats land.
      gridEl.querySelector(`[data-cell="${cell}"]`)?.setAttribute("tabindex", "-1");
      const target = gridEl.querySelector<SVGGElement>(`[data-cell="${next}"]`);
      target?.setAttribute("tabindex", "0");
      target?.focus();
      s.focus = next;
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      s.focus = cell;
      refocus = true;
      s.labels[cell] = actionFor(cell);
      cancel();
      draw();
    }
  };

  const onTap = (event: MouseEvent) => {
    const cell = cellOf(event.target as Element);
    if (!touched || cell === null) return;
    s.focus = cell;
    s.labels[cell] = actionFor(cell);
    cancel();
    draw();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="brush"]');
    if (b) {
      s.brush = Number(b.value);
      schedule();
    }
  };
  const onChange = (event: Event) => {
    const input = event.target as HTMLInputElement;
    if (input.name !== "mh") return;
    s.multihomed[Number(input.value)] = input.checked;
    schedule();
  };

  gridEl.addEventListener("pointerdown", onDown);
  gridEl.addEventListener("pointermove", onMove);
  gridEl.addEventListener("pointerup", onUp);
  gridEl.addEventListener("pointercancel", onUp);
  gridEl.addEventListener("keydown", onKey);
  gridEl.addEventListener("click", onTap);
  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  // Back and forward navigation can restore checkbox states.
  for (const box of figure.querySelectorAll<HTMLInputElement>('input[name="mh"]')) s.multihomed[Number(box.value)] = box.checked;
  enableControls(figure);
  draw();
  return () => {
    gridEl.removeEventListener("pointerdown", onDown);
    gridEl.removeEventListener("pointermove", onMove);
    gridEl.removeEventListener("pointerup", onUp);
    gridEl.removeEventListener("pointercancel", onUp);
    gridEl.removeEventListener("keydown", onKey);
    gridEl.removeEventListener("click", onTap);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
    cancel();
  };
}
