// Browser side of the eviction-ranking figure: dragging a pod's usage bar
// (or arrow keys on it) changes its working set, clicking its priority badge
// cycles the priority, and both orders are recomputed from the model.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { available, ceiling, PODS, PRIORITIES, type Pod } from "./model";
import { lists, mibOf, summary, svg, Y_MAX } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.eviction-ranking");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plot = part("plot");
  let pods: Pod[] = PODS.map((p) => ({ ...p }));
  let drag: { i: number; pointer: number } | null = null;
  let focus: string | null = null;

  const draw = () => {
    plot.innerHTML = svg(pods);
    const l = lists(pods);
    part("kubelet").innerHTML = l.kubelet;
    part("kernel").innerHTML = l.kernel;
    part("summary").textContent = summary(pods);
    if (focus) plot.querySelector<SVGGElement>(focus)?.focus();
  };
  const frame = frameScheduler(draw);

  const setUsage = (i: number, mib: number) => {
    const p = pods[i];
    // The node cannot hand out more than it has: usage stops where memory.available reaches 0.
    const room = p.usage + available(pods);
    const usage = Math.min(room, Math.round(Math.min(ceiling(p, Y_MAX), Math.max(0, mib)) / 4) * 4);
    if (usage === p.usage) return;
    pods = pods.map((q, j) => (j === i ? { ...q, usage } : q));
    frame.schedule();
  };

  const cyclePriority = (i: number) => {
    const at = PRIORITIES.indexOf(pods[i].priority);
    pods = pods.map((q, j) => (j === i ? { ...q, priority: PRIORITIES[(at + 1) % PRIORITIES.length] } : q));
    focus = `.evr-prio[data-i="${i}"]`;
    frame.schedule();
  };

  const mibAt = (event: PointerEvent): number | null => {
    const el = plot.querySelector<SVGSVGElement>("svg");
    const pt = el && svgPoint(el, event);
    return pt ? mibOf(pt.y) : null;
  };

  const onPointerDown = (event: PointerEvent) => {
    const bar = (event.target as Element).closest<SVGGElement>(".evr-bar");
    if (!bar) return;
    event.preventDefault();
    const i = Number(bar.dataset.i);
    drag = { i, pointer: event.pointerId };
    focus = `.evr-bar[data-i="${i}"]`;
    bar.focus();
    plot.setPointerCapture(event.pointerId);
    figure.dataset.dragging = "true";
    const mib = mibAt(event);
    if (mib !== null) setUsage(i, mib);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const mib = mibAt(event);
    if (mib !== null) setUsage(drag.i, mib);
  };

  const endDrag = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    drag = null;
    delete figure.dataset.dragging;
    if (plot.hasPointerCapture(event.pointerId)) plot.releasePointerCapture(event.pointerId);
  };

  const onClick = (event: MouseEvent) => {
    const prio = (event.target as Element).closest<SVGGElement>(".evr-prio");
    if (prio) cyclePriority(Number(prio.dataset.i));
  };

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const prio = target.closest<SVGGElement>(".evr-prio");
    if (prio && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      cyclePriority(Number(prio.dataset.i));
      return;
    }
    const bar = target.closest<SVGGElement>(".evr-bar");
    if (!bar) return;
    const i = Number(bar.dataset.i);
    const step = { ArrowUp: 16, ArrowRight: 16, ArrowDown: -16, ArrowLeft: -16, PageUp: 128, PageDown: -128 }[event.key];
    let to: number | null = step === undefined ? null : pods[i].usage + step * (event.shiftKey ? 4 : 1);
    if (event.key === "Home") to = 0;
    if (event.key === "End") to = ceiling(pods[i], Y_MAX);
    if (to === null) return;
    event.preventDefault();
    focus = `.evr-bar[data-i="${i}"]`;
    setUsage(i, to);
  };

  const onButton = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (b?.name !== "reset") return;
    pods = PODS.map((p) => ({ ...p }));
    focus = null;
    frame.schedule();
  };

  plot.addEventListener("pointerdown", onPointerDown);
  plot.addEventListener("pointermove", onPointerMove);
  plot.addEventListener("pointerup", endDrag);
  plot.addEventListener("pointercancel", endDrag);
  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  figure.addEventListener("click", onButton);
  enableControls(figure);
  draw();

  return () => {
    plot.removeEventListener("pointerdown", onPointerDown);
    plot.removeEventListener("pointermove", onPointerMove);
    plot.removeEventListener("pointerup", endDrag);
    plot.removeEventListener("pointercancel", endDrag);
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onButton);
    frame.cancel();
  };
}
