// Browser side of the lease failover figure. Every control is on the
// timeline: drag the dashed failure line (or focus it and use the arrow,
// Page Up/Down, Home and End keys) to move the failure; press a lane's label
// switch (or Enter or Space on it) to change S2's replication or S1's lease.
// The timeline, legend and readout are recomputed from the simulation.

import { frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { AT_MAX, AT_MIN, PRESETS, presetKey, simulate, type Outcome, type Setting } from "./model";
import { atFromX, chart, describe, legend, NARROW_PX, pick, readout, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lf");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const preset = PRESETS[presetKey(figure.dataset.preset)];
  const s: Setting = { ...preset.setting };
  const plot = part("plot");
  const detail = part("detail");
  let narrow = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX;
  let current: Outcome = simulate(s);
  const width = () => (narrow ? W_NARROW : W);

  const draw = () => {
    const active = document.activeElement as Element | null;
    const inside = active && figure.contains(active);
    const focus = inside ? (active!.closest(".lf-handle") ? ".lf-handle" : active!.closest(".lf-switch") ? `.lf-switch[data-switch="${active!.closest(".lf-switch")!.getAttribute("data-switch")}"]` : null) : null;
    current = simulate(s);
    detail.textContent = "";
    plot.innerHTML = chart(current, width(), { rows: preset.rows, live: true });
    part("legend").innerHTML = legend(s);
    part("readout").innerHTML = readout(current);
    if (focus) plot.querySelector<SVGGElement>(focus)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const setAt = (at: number) => {
    const v = Math.min(AT_MAX, Math.max(AT_MIN, at));
    if (v !== s.at) {
      s.at = v;
      schedule();
    }
  };

  // Dragging the failure line. Pointer capture is on the plot's container,
  // which survives the redraws that replace the SVG.
  let dragging = false;
  const fromEvent = (event: PointerEvent) => {
    const svg = plot.querySelector<SVGSVGElement>("svg");
    const p = svg && svgPoint(svg, event);
    if (p) setAt(atFromX(svg!.viewBox.baseVal.width, p.x));
  };
  const onDown = (event: PointerEvent) => {
    if (!(event.target as Element).closest(".lf-handle")) return;
    dragging = true;
    plot.setPointerCapture(event.pointerId);
    event.preventDefault();
    fromEvent(event);
  };
  const onMove = (event: PointerEvent) => {
    if (dragging) fromEvent(event);
  };
  const onUp = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (plot.hasPointerCapture(event.pointerId)) plot.releasePointerCapture(event.pointerId);
  };

  const flip = (el: Element | null): boolean => {
    const g = el?.closest(".lf-switch");
    if (!g || !figure.contains(g)) return false;
    if (g.getAttribute("data-switch") === "sync") s.sync = !s.sync;
    else s.lease = !s.lease;
    schedule();
    return true;
  };

  // A tap (or click) on a client's lane shows the nearest operation's details,
  // which a hover shows as the bar's title.
  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    if (flip(target) || target.closest(".lf-handle")) return;
    const svg = plot.querySelector<SVGSVGElement>("svg");
    const p = svg && svgPoint(svg, event);
    if (!p) return;
    const op = pick(current, svg!.viewBox.baseVal.width, p.x, p.y);
    detail.textContent = op ? describe(current, op) : "";
  };

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    if (target.closest(".lf-handle")) {
      const step: Record<string, number> = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10, PageDown: -50, PageUp: 50 };
      if (event.key in step) setAt(s.at + step[event.key]);
      else if (event.key === "Home") setAt(AT_MIN);
      else if (event.key === "End") setAt(AT_MAX);
      else return;
      event.preventDefault();
    } else if ((event.key === "Enter" || event.key === " ") && flip(target)) {
      event.preventDefault();
    }
  };

  // The build renders the wide layout; a narrow figure redraws with a smaller
  // coordinate system so the labels stay legible.
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  draw();
  return () => {
    cancel();
    ro.disconnect();
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
  };
}
