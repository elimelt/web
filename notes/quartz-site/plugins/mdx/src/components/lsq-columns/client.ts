// Browser side of the least-squares columns figure: drag the column tips in
// the plane, b up and down, or the kappa marker along the chart's axis; the
// same handles take arrow keys. Each new problem is solved and its errors are
// added to the chart's history when a drag or key press ends.

import { frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { solveAll, type Result } from "./model";
import { chart, heightAt, HISTORY, initialState, logKAt, moveColumn, probe, readout, scaleGap, setHeight, setKappa, setLength, table, unproject, view, type State } from "./render";

type Grab = { kind: "col"; i: 0 | 1 } | { kind: "b" } | { kind: "kappa" };

const selector = (g: Grab) => (g.kind === "col" ? `[data-col="${g.i}"]` : g.kind === "b" ? "[data-b]" : "[data-kappa]");

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lsq-columns");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const hosts = [part("view"), part("chart")];
  let state: State = initialState();
  let result: Result = solveAll(state.shape);
  let grab: Grab | null = null;
  let last = "";

  const grabOf = (el: Element | null): Grab | null => {
    const h = el?.closest?.(".lsq-columns-handle");
    if (!h) return null;
    if (h.hasAttribute("data-col")) return { kind: "col", i: Number(h.getAttribute("data-col")) as 0 | 1 };
    if (h.hasAttribute("data-b")) return { kind: "b" };
    return { kind: "kappa" };
  };

  const draw = () => {
    const focused = document.activeElement && figure.contains(document.activeElement) ? grabOf(document.activeElement) : null;
    hosts[0].innerHTML = view(state, result);
    hosts[1].innerHTML = chart(state, result);
    part("readout").innerHTML = readout(result);
    part("table").innerHTML = table(result);
    // Quartz wrapped the build's table in .table-container; match it.
    const t = part("table").querySelector("table");
    if (t) {
      const wrap = document.createElement("div");
      wrap.className = "table-container";
      t.replaceWith(wrap);
      wrap.append(t);
    }
    figure.dataset.dragging = grab ? "1" : "";
    if (focused) figure.querySelector<SVGGElement>(selector(focused))?.focus({ preventScroll: true });
  };
  const { schedule, cancel } = frameScheduler(draw);

  const solve = () => {
    result = solveAll(state.shape);
    schedule();
  };
  /** Adds the current problem to the chart's history. */
  const remember = () => {
    const key = JSON.stringify(state.shape);
    if (key === last) return;
    last = key;
    state = { ...state, history: [...state.history, probe(result)].slice(-HISTORY) };
    schedule();
  };

  const pointAt = (host: HTMLElement, event: PointerEvent) => {
    const svg = host.querySelector<SVGSVGElement>("svg");
    return svg ? svgPoint(svg, event) : null;
  };
  const apply = (g: Grab, x: number, y: number) => {
    const s = state.shape;
    if (g.kind === "col") {
      const [u, v] = unproject(x, y);
      state = { ...state, shape: moveColumn(s, g.i, u, v) };
    } else if (g.kind === "b") state = { ...state, shape: setHeight(s, heightAt(s, y)) };
    else state = { ...state, shape: setKappa(s, logKAt(x)) };
    solve();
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
    const pt = pointAt(event.currentTarget as HTMLElement, event);
    if (pt) apply(grab, pt.x, pt.y);
  };
  const onUp = (event: PointerEvent) => {
    if (!grab) return;
    grab = null;
    const host = event.currentTarget as HTMLElement;
    if (host.hasPointerCapture(event.pointerId)) host.releasePointerCapture(event.pointerId);
    remember();
  };
  const onKey = (event: KeyboardEvent) => {
    const g = grabOf(event.target as Element);
    if (!g) return;
    const k = event.key;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(k)) return;
    event.preventDefault();
    const s = state.shape;
    const big = event.shiftKey;
    if (g.kind === "col") {
      if (k === "ArrowLeft" || k === "ArrowRight") state = { ...state, shape: scaleGap(s, g.i, k === "ArrowLeft" ? (big ? 0.25 : 0.7) : big ? 4 : 1 / 0.7) };
      else {
        const l = g.i === 0 ? s.l1 : s.l2;
        state = { ...state, shape: setLength(s, g.i, l + (k === "ArrowUp" ? 0.05 : -0.05)) };
      }
    } else if (g.kind === "b") {
      const step = big ? 0.2 : 0.05;
      state = { ...state, shape: setHeight(s, s.h + (k === "ArrowUp" || k === "ArrowRight" ? step : -step)) };
    } else {
      const lk = Math.log10(result.kappa) + (k === "ArrowRight" || k === "ArrowUp" ? 1 : -1) * (big ? 1 : 0.25);
      state = { ...state, shape: setKappa(s, lk) };
    }
    result = solveAll(state.shape);
    remember();
  };

  for (const h of hosts) {
    h.addEventListener("pointerdown", onDown);
    h.addEventListener("pointermove", onMove);
    h.addEventListener("pointerup", onUp);
    h.addEventListener("pointercancel", onUp);
    h.addEventListener("keydown", onKey);
  }
  draw();
  return () => {
    for (const h of hosts) {
      h.removeEventListener("pointerdown", onDown);
      h.removeEventListener("pointermove", onMove);
      h.removeEventListener("pointerup", onUp);
      h.removeEventListener("pointercancel", onUp);
      h.removeEventListener("keydown", onKey);
    }
    cancel();
  };
}
