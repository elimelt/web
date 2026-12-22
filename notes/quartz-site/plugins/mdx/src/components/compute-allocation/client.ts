// Browser side of the compute-allocation figure: the reader drags the pin
// across the loss surface (or moves it with the arrow keys), clicks a
// published model to jump there, and sets a serving volume. Every change
// recomputes the readout and redraws both copies of the plane.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { PUBLISHED, read } from "./model";
import { GEOMS, clampPin, dAt, nAt, readout, servedAt, servedText, svg, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.compute-allocation");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const plot = part("plot");
  const served = input("served");
  const state: State = {
    n: Number(figure.dataset.n),
    d: Number(figure.dataset.d),
    served: servedAt(Number(served.value)),
  };
  let dragging = false;

  const visibleSvg = (): SVGSVGElement | null => {
    for (const el of plot.querySelectorAll<SVGSVGElement>(":scope > svg")) if (el.getBoundingClientRect().width > 0) return el;
    return null;
  };

  const draw = () => {
    const active = document.activeElement;
    const focusPin = active?.closest?.(".compute-allocation-pin") != null;
    const focusPub = active?.closest?.(".compute-allocation-pub")?.getAttribute("data-id");
    const r = read(state.n, state.d, state.served);
    plot.innerHTML = GEOMS.map((g) => svg(g, state, r)).join("");
    part("readout").innerHTML = readout(state, r);
    output("served-out").value = servedText(state.served);
    served.setAttribute("aria-valuetext", servedText(state.served));
    const vis = visibleSvg();
    if (vis && focusPin) vis.querySelector<SVGGElement>(".compute-allocation-pin")?.focus();
    else if (vis && focusPub) vis.querySelector<SVGGElement>(`.compute-allocation-pub[data-id="${focusPub}"]`)?.focus();
  };
  const frame = frameScheduler(draw);

  const moveTo = (event: PointerEvent) => {
    const el = visibleSvg();
    if (!el) return;
    const p = svgPoint(el, event);
    if (!p) return;
    const g = GEOMS.find((x) => el.classList.contains(`compute-allocation-svg-${x.key}`)) ?? GEOMS[0];
    const next = clampPin(nAt(g, p.x), dAt(g, p.y));
    state.n = next.n;
    state.d = next.d;
    frame.schedule();
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const target = event.target as Element;
    const pub = target.closest(".compute-allocation-pub");
    if (pub) {
      const p = PUBLISHED.find((x) => x.id === pub.getAttribute("data-id"));
      if (p) {
        state.n = p.n;
        state.d = p.d;
        frame.schedule();
      }
      return;
    }
    if (!target.closest("svg")) return;
    event.preventDefault();
    dragging = true;
    plot.setPointerCapture(event.pointerId);
    moveTo(event);
    // Keep the pin focused, so the keyboard continues from where the drag ended.
    requestAnimationFrame(() => visibleSvg()?.querySelector<SVGGElement>(".compute-allocation-pin")?.focus({ preventScroll: true }));
  };
  const onMove = (event: PointerEvent) => {
    if (dragging) moveTo(event);
  };
  const onUp = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (plot.hasPointerCapture(event.pointerId)) plot.releasePointerCapture(event.pointerId);
  };

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const pub = target.closest(".compute-allocation-pub");
    if (pub && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      const p = PUBLISHED.find((x) => x.id === pub.getAttribute("data-id"));
      if (p) {
        state.n = p.n;
        state.d = p.d;
        frame.schedule();
      }
      return;
    }
    if (!target.closest(".compute-allocation-pin")) return;
    const step = event.shiftKey ? 0.25 : 0.05;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const mv = moves[event.key];
    if (!mv) return;
    event.preventDefault();
    const next = clampPin(state.n * 10 ** mv[0], state.d * 10 ** mv[1]);
    state.n = next.n;
    state.d = next.d;
    frame.schedule();
  };

  const onInput = () => {
    state.served = servedAt(Number(served.value));
    frame.schedule();
  };

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  served.addEventListener("input", onInput);
  enableControls(figure);
  draw();

  return () => {
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    served.removeEventListener("input", onInput);
    frame.cancel();
  };
}
