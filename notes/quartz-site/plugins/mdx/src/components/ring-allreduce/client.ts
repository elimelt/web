// Browser side of the AllReduce bandwidth figure: dragging a worker up or
// down (or the arrow keys on it) sets its NIC's rate, the − and + buttons
// remove or add a worker, and both algorithms are timed again on the new NICs.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { BW_MIN, BW_STEP, clampBw, WORKERS } from "./model";
import { bars, diagram, initialState, resize, type State } from "./render";

/** Pixels of vertical drag for the whole range of rates. */
const DRAG_PX = 120;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rar");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const ring = part("ring");
  let s: State = initialState({ n: figure.dataset.n });
  let drag: { id: number; w: number; y: number; bw: number } | null = null;
  let refocus = -1;

  const draw = () => {
    ring.innerHTML = diagram(s, true);
    part("bars").innerHTML = bars(s);
    part("count").textContent = `${s.n} workers`;
    button("fewer").disabled = s.n <= WORKERS[0];
    button("more").disabled = s.n >= WORKERS[WORKERS.length - 1];
    button("equal").disabled = s.bw.every((b) => b === 1);
    if (refocus >= 0) ring.querySelector<SVGElement>(`[data-worker="${refocus}"]`)?.focus();
    refocus = -1;
  };
  const sched = frameScheduler(draw);

  const setBw = (w: number, value: number, focus: boolean) => {
    const v = clampBw(value);
    if (focus) refocus = w;
    if (v === s.bw[w] && !focus) return;
    s = { ...s, bw: s.bw.map((b, i) => (i === w ? v : b)) };
    sched.schedule();
  };

  const onPointerDown = (event: PointerEvent) => {
    const node = (event.target as Element).closest<SVGElement>("[data-worker]");
    if (!node) return;
    event.preventDefault();
    const w = Number(node.dataset.worker);
    drag = { id: event.pointerId, w, y: event.clientY, bw: s.bw[w] };
    ring.setPointerCapture(event.pointerId);
    setBw(w, s.bw[w], true);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    setBw(drag.w, drag.bw + ((drag.y - event.clientY) / DRAG_PX) * (1 - BW_MIN), false);
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    if (ring.hasPointerCapture(event.pointerId)) ring.releasePointerCapture(event.pointerId);
  };

  const onKey = (event: KeyboardEvent) => {
    const node = (event.target as Element).closest<SVGElement>("[data-worker]");
    if (!node) return;
    const w = Number(node.dataset.worker);
    const step: Record<string, number> = { ArrowUp: BW_STEP, ArrowRight: BW_STEP, ArrowDown: -BW_STEP, ArrowLeft: -BW_STEP, PageUp: 0.25, PageDown: -0.25 };
    if (event.key in step) setBw(w, s.bw[w] + step[event.key], true);
    else if (event.key === "Home") setBw(w, BW_MIN, true);
    else if (event.key === "End") setBw(w, 1, true);
    else return;
    event.preventDefault();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "fewer") s = resize(s, s.n - 1);
    else if (b.name === "more") s = resize(s, s.n + 1);
    else if (b.name === "equal") s = { ...s, bw: s.bw.map(() => 1) };
    else return;
    sched.schedule();
  };

  ring.addEventListener("pointerdown", onPointerDown);
  ring.addEventListener("pointermove", onPointerMove);
  ring.addEventListener("pointerup", onPointerUp);
  ring.addEventListener("pointercancel", onPointerUp);
  ring.addEventListener("keydown", onKey);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    sched.cancel();
    ring.removeEventListener("pointerdown", onPointerDown);
    ring.removeEventListener("pointermove", onPointerMove);
    ring.removeEventListener("pointerup", onPointerUp);
    ring.removeEventListener("pointercancel", onPointerUp);
    ring.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onClick);
  };
}
