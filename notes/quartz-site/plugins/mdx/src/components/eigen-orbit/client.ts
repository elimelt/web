// Browser side of the eigenvalue orbit: pointer drags and arrow keys on the
// eigenvalue handles, the eigenvector handles and the starting vector.

import { frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { run, type Vec } from "./model";
import { chart, complexPanel, key, dragLambda, fromScreen, initialState, lambdaAt, phasePanel, readout, turnVector, type State } from "./render";

type Grab = { kind: "lambda" | "vec"; i: 0 | 1 } | { kind: "start" };

const keyOf = (g: Grab) => (g.kind === "start" ? `[data-start]` : g.kind === "lambda" ? `[data-lambda="${g.i}"]` : `[data-vec="${g.i}"]`);

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.eigen-orbit");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const panels = [part("complex"), part("phase")];
  let state: State = initialState();
  let grab: Grab | null = null;

  const grabOf = (el: Element | null): Grab | null => {
    const h = el?.closest?.(".eigen-orbit-handle");
    if (!h) return null;
    if (h.hasAttribute("data-start")) return { kind: "start" };
    if (h.hasAttribute("data-lambda")) return { kind: "lambda", i: Number(h.getAttribute("data-lambda")) as 0 | 1 };
    return { kind: "vec", i: Number(h.getAttribute("data-vec")) as 0 | 1 };
  };

  const draw = () => {
    const focused = document.activeElement && figure.contains(document.activeElement) ? grabOf(document.activeElement) : null;
    const r = run(state.s, state.x0);
    panels[0].innerHTML = complexPanel(state);
    panels[1].innerHTML = phasePanel(state, r);
    part("chart").innerHTML = chart(state, r);
    part("readout").innerHTML = readout(state, r);
    part("key").innerHTML = key(r);
    figure.dataset.dragging = grab ? "1" : "";
    // Keep keyboard focus on the handle that had it; a pointer drag doesn't take focus.
    const keep = focused;
    if (keep) figure.querySelector<SVGGElement>(keyOf(keep))?.focus({ preventScroll: true });
  };
  const { schedule, cancel } = frameScheduler(draw);

  const moveTo = (g: Grab, v: Vec) => {
    if (g.kind === "lambda") state = dragLambda(state, g.i, v[0], v[1]);
    else {
      const t = Math.atan2(v[1], v[0]);
      if (g.kind === "vec") state = turnVector(state, g.i, t);
      else state = { ...state, x0: [Math.cos(t), Math.sin(t)] };
    }
    schedule();
  };

  const onDown = (event: PointerEvent) => {
    const g = grabOf(event.target as Element);
    if (!g) return;
    event.preventDefault();
    grab = g;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (!grab) return;
    const host = event.currentTarget as HTMLElement;
    const svg = host.querySelector<SVGSVGElement>("svg");
    const pt = svg && svgPoint(svg, event);
    if (pt) moveTo(grab, fromScreen(pt.x, pt.y));
  };
  const onUp = (event: PointerEvent) => {
    if (!grab) return;
    grab = null;
    const host = event.currentTarget as HTMLElement;
    if (host.hasPointerCapture(event.pointerId)) host.releasePointerCapture(event.pointerId);
    schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    const g = grabOf(event.target as Element);
    if (!g) return;
    const dirs: Record<string, Vec> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const d = dirs[event.key];
    if (!d) return;
    event.preventDefault();
    if (g.kind === "lambda") {
      const step = event.shiftKey ? 0.1 : 0.02;
      const [re, im] = lambdaAt(state, g.i);
      // From the real axis, one step up or down leaves it at once.
      const dy = d[1] && im === 0 ? d[1] * Math.max(step, 0.08) : d[1] * step;
      state = dragLambda(state, g.i, re + d[0] * step, im + dy);
    } else {
      // Left and down turn clockwise, right and up counterclockwise.
      const turn = ((d[0] + d[1]) * (event.shiftKey ? 10 : 2) * Math.PI) / 180;
      if (g.kind === "vec") {
        const t = g.i === 0 ? state.s.t1 : state.s.t2;
        state = turnVector(state, g.i, t + turn);
      } else {
        const t = Math.atan2(state.x0[1], state.x0[0]) + turn;
        state = { ...state, x0: [Math.cos(t), Math.sin(t)] };
      }
    }
    schedule();
  };

  for (const p of panels) {
    p.addEventListener("pointerdown", onDown);
    p.addEventListener("pointermove", onMove);
    p.addEventListener("pointerup", onUp);
    p.addEventListener("pointercancel", onUp);
    p.addEventListener("keydown", onKey);
  }
  draw();
  return () => {
    for (const p of panels) {
      p.removeEventListener("pointerdown", onDown);
      p.removeEventListener("pointermove", onMove);
      p.removeEventListener("pointerup", onUp);
      p.removeEventListener("pointercancel", onUp);
      p.removeEventListener("keydown", onKey);
    }
    cancel();
  };
}
