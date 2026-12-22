// Browser side of the lease pause figure: drag the fault block along P1's
// lane or stretch it by its right edge, drag P1's clock ticks to change the
// rate of its clock, and flip the fault kind and the storage server's
// sequencer check. Every change reruns the simulation and redraws both
// layouts from the same functions the build used.

import { frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { DUR_MAX, DUR_MIN, RATE_MAX, RATE_MIN, simulate, slotCount, slotTime, T_END, type Setup } from "./model";
import { CLOCK_TICKS, initialSetup, LAYOUTS, readout, svg, tOf, type Layout } from "./render";

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const round = (x: number, step: number) => Math.round(x / step) * step;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lease-pause-fencing");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plot = part("plot");
  let setup: Setup = initialSetup({ kind: figure.dataset.fault });
  let drag: { what: "fault" | "edge" | "clock"; layout: Layout; svg: SVGSVGElement; offset: number; tick: number } | null = null;

  const focusKey = (): string | null => {
    const el = (document.activeElement as Element | null)?.closest?.("[tabindex]");
    if (!el || !plot.contains(el)) return null;
    const layout = el.closest("svg")?.classList.contains("lease-pause-fencing-narrow") ? "narrow" : "wide";
    const which = el.getAttribute("data-switch") ?? el.getAttribute("data-kind") ?? el.getAttribute("class")?.split(" ")[0] ?? "";
    return `${layout}|${which}`;
  };

  const draw = () => {
    const key = focusKey();
    const run = simulate(setup);
    plot.innerHTML = LAYOUTS.map((L) => svg(L, run, true)).join("");
    part("readout").innerHTML = readout(run);
    if (key) {
      const [layout, w] = key.split("|");
      const which = w === "pause" || w === "partition" ? setup.kind : w;
      const s = plot.querySelector(`svg.lease-pause-fencing-${layout}`);
      const el =
        s?.querySelector<SVGElement>(`[data-switch="${which}"]`) ??
        s?.querySelector<SVGElement>(`[data-kind="${which}"]`) ??
        s?.querySelector<SVGElement>(`.${which}`);
      el?.focus();
    }
  };
  const { schedule, cancel } = frameScheduler(draw);
  const update = (next: Partial<Setup>) => {
    const s = { ...setup, ...next };
    s.rate = clamp(round(s.rate, 0.01), RATE_MIN, RATE_MAX);
    s.slot = clamp(s.slot, 0, slotCount(s.rate) - 2);
    s.duration = clamp(round(s.duration, 0.1), DUR_MIN, DUR_MAX);
    if (JSON.stringify(s) === JSON.stringify(setup)) return;
    setup = s;
    schedule();
  };

  const layoutOf = (el: Element): { layout: Layout; svg: SVGSVGElement } | null => {
    const s = el.closest<SVGSVGElement>("svg");
    if (!s) return null;
    return { layout: s.classList.contains("lease-pause-fencing-narrow") ? LAYOUTS[1] : LAYOUTS[0], svg: s };
  };
  const timeAt = (d: { layout: Layout; svg: SVGSVGElement }, e: PointerEvent): number | null => {
    const pt = svgPoint(d.svg, e);
    return pt ? tOf(d.layout, pt.x) : null;
  };
  const nearestSlot = (t: number): number => Math.round(t * setup.rate - 0.5);

  const onDown = (e: PointerEvent) => {
    const target = e.target as Element;
    const el = target.closest(".lease-pause-fencing-edge, .lease-pause-fencing-fault, .lease-pause-fencing-clock");
    if (!el) return;
    const d = layoutOf(el);
    if (!d) return;
    const t = timeAt(d, e);
    if (t === null) return;
    e.preventDefault();
    (el as SVGElement).focus();
    const what = el.classList.contains("lease-pause-fencing-edge") ? "edge" : el.classList.contains("lease-pause-fencing-fault") ? "fault" : "clock";
    // The clock tick nearest the pointer is the one that follows it.
    const ticks = CLOCK_TICKS.filter((c) => c > 0 && c / setup.rate <= T_END);
    const tick = ticks.reduce((best, c) => (Math.abs(c / setup.rate - t) < Math.abs(best / setup.rate - t) ? c : best), ticks[0]);
    drag = { what, ...d, offset: t - slotTime(setup.rate, setup.slot), tick };
    plot.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    const t = timeAt(drag, e);
    if (t === null) return;
    if (drag.what === "edge") update({ duration: t - slotTime(setup.rate, setup.slot) });
    else if (drag.what === "fault") update({ slot: nearestSlot(t - drag.offset) });
    else if (t > 0.5) update({ rate: drag.tick / t });
  };
  const onUp = (e: PointerEvent) => {
    if (!drag) return;
    drag = null;
    if (plot.hasPointerCapture(e.pointerId)) plot.releasePointerCapture(e.pointerId);
  };

  const toggle = (el: Element): boolean => {
    const sw = el.closest(".lease-pause-fencing-switch");
    if (sw) {
      update({ sequencers: !setup.sequencers });
      return true;
    }
    const kind = el.closest(".lease-pause-fencing-kind")?.getAttribute("data-kind");
    if (kind === "pause" || kind === "partition") {
      update({ kind });
      return true;
    }
    return false;
  };
  const onClick = (e: MouseEvent) => {
    if (toggle(e.target as Element)) e.preventDefault();
  };

  const onKey = (e: KeyboardEvent) => {
    const el = e.target as Element;
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if ((e.key === "Enter" || e.key === " ") && toggle(el)) {
      e.preventDefault();
      return;
    }
    if (el.closest(".lease-pause-fencing-kind") && step !== undefined) {
      update({ kind: setup.kind === "pause" ? "partition" : "pause" });
    } else if (el.closest(".lease-pause-fencing-fault")) {
      if (step !== undefined) update({ slot: setup.slot + step });
      else if (e.key === "Home") update({ slot: 0 });
      else if (e.key === "End") update({ slot: slotCount(setup.rate) });
      else return;
    } else if (el.closest(".lease-pause-fencing-edge")) {
      if (step !== undefined) update({ duration: setup.duration + step * (e.shiftKey ? 0.1 : 0.5) });
      else if (e.key === "Home") update({ duration: DUR_MIN });
      else if (e.key === "End") update({ duration: DUR_MAX });
      else return;
    } else if (el.closest(".lease-pause-fencing-clock")) {
      if (step !== undefined) update({ rate: setup.rate + step * 0.01 });
      else if (e.key === "Home") update({ rate: RATE_MIN });
      else if (e.key === "End") update({ rate: RATE_MAX });
      else return;
    } else return;
    e.preventDefault();
  };

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  draw();

  return () => {
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    cancel();
  };
}
