// Browser side of the SSP timeline. Clicking an iteration bar makes it slower
// and clicking a worker's label slows every iteration of that worker; dragging
// the bound line in the clock-gap strip (or the arrow keys on its knob) sets
// s. Each change reruns the simulation on the edited device times.

import { enableControls, frameScheduler, svgPoint } from "../../shared/dom";
import { BOUNDS } from "./model";
import { baseTimes, boundAt, chart, compute, geometry, NARROW_PX, stats, W, W_NARROW, type Computed, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rzssp");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const chartEl = figure.querySelector<HTMLElement>('[data-part="chart"]')!;
  const statsEl = figure.querySelector<HTMLElement>('[data-part="stats"]')!;
  const clear = figure.querySelector<HTMLButtonElement>('button[name="clear"]')!;
  const base = baseTimes(s.seed);
  let c: Computed = compute(s, base);
  let width = W;
  let dragging = -1;
  /** What to focus after the redraw: a bar key, a worker label, or the knob. */
  let refocus: string | null = null;

  const pick = () => (figure.clientWidth > 0 && figure.clientWidth < NARROW_PX ? W_NARROW : W);
  const draw = () => {
    width = pick();
    chartEl.innerHTML = chart(s, c, width, true);
    statsEl.innerHTML = stats(s, c);
    clear.disabled = s.slow.length === 0 && !s.straggler.some(Boolean);
    if (refocus) chartEl.querySelector<SVGElement>(refocus)?.focus();
    refocus = null;
  };
  const sched = frameScheduler(draw);
  const rerun = () => {
    c = compute(s, base);
    sched.schedule();
  };

  const toggleBar = (key: string) => {
    s.slow = s.slow.includes(key) ? s.slow.filter((k) => k !== key) : [...s.slow, key];
    s.focus = key;
    refocus = `[data-key="${key}"]`;
    rerun();
  };
  const toggleWorker = (w: number) => {
    s.straggler = s.straggler.map((on, i) => (i === w ? !on : on));
    refocus = `[data-worker="${w}"]`;
    rerun();
  };
  const setBound = (i: number, focusKnob: boolean) => {
    const next = Math.min(BOUNDS.length - 1, Math.max(0, i));
    if (focusKnob) refocus = ".rzssp-knob";
    if (next === s.bound) {
      if (focusKnob) sched.schedule();
      return;
    }
    s.bound = next;
    rerun();
  };

  const boundFromPointer = (event: PointerEvent): number | null => {
    const svg = chartEl.querySelector<SVGSVGElement>("svg");
    const p = svg && svgPoint(svg, event);
    return p ? boundAt(geometry(width).level(p.y)) : null;
  };

  const onPointerDown = (event: PointerEvent) => {
    const target = event.target as Element;
    if (!target.closest(".rzssp-knob, .rzssp-drag")) return;
    event.preventDefault();
    dragging = event.pointerId;
    chartEl.setPointerCapture(event.pointerId);
    const i = boundFromPointer(event);
    if (i !== null) setBound(i, true);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== dragging) return;
    const i = boundFromPointer(event);
    if (i !== null) setBound(i, false);
  };
  const onPointerUp = (event: PointerEvent) => {
    if (event.pointerId !== dragging) return;
    dragging = -1;
    if (chartEl.hasPointerCapture(event.pointerId)) chartEl.releasePointerCapture(event.pointerId);
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const bar = target.closest<SVGElement>("[data-key]");
    if (bar) return toggleBar(bar.dataset.key!);
    const wb = target.closest<SVGElement>("[data-worker]");
    if (wb) toggleWorker(Number(wb.dataset.worker));
  };

  /** The bar to move to from `key` with an arrow key, by iteration on a lane and by time across lanes. */
  const neighbour = (key: string, dir: string): string | null => {
    const spans = c.run.spans;
    const [w, it] = key.split(":").map(Number);
    const cur = spans.find((sp) => sp.worker === w && sp.iter === it);
    if (!cur) return null;
    if (dir === "ArrowLeft" || dir === "ArrowRight") {
      const want = it + (dir === "ArrowRight" ? 1 : -1);
      return spans.some((sp) => sp.worker === w && sp.iter === want) ? `${w}:${want}` : null;
    }
    const lane = w + (dir === "ArrowDown" ? 1 : -1);
    const mid = (cur.start + cur.end) / 2;
    let best: string | null = null;
    let dist = Infinity;
    for (const sp of spans) {
      if (sp.worker !== lane) continue;
      const d = Math.abs((sp.start + sp.end) / 2 - mid);
      if (d < dist) {
        dist = d;
        best = `${sp.worker}:${sp.iter}`;
      }
    }
    return best;
  };

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const activate = event.key === "Enter" || event.key === " ";
    if (target.closest(".rzssp-knob")) {
      const step: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 1, PageDown: -1 };
      if (event.key in step) setBound(s.bound + step[event.key], true);
      else if (event.key === "Home") setBound(0, true);
      else if (event.key === "End") setBound(BOUNDS.length - 1, true);
      else return;
      event.preventDefault();
      return;
    }
    const bar = target.closest<SVGElement>("[data-key]");
    if (bar) {
      const key = bar.dataset.key!;
      if (activate) {
        event.preventDefault();
        toggleBar(key);
      } else if (event.key.startsWith("Arrow")) {
        event.preventDefault();
        const next = neighbour(key, event.key);
        if (next) {
          s.focus = next;
          refocus = `[data-key="${next}"]`;
          sched.schedule();
        }
      }
      return;
    }
    const wb = target.closest<SVGElement>("[data-worker]");
    if (wb && activate) {
      event.preventDefault();
      toggleWorker(Number(wb.dataset.worker));
    }
  };

  const onClear = () => {
    s.slow = [];
    s.straggler = s.straggler.map(() => false);
    rerun();
  };

  const ro = new ResizeObserver(() => {
    if (pick() !== width) sched.schedule();
  });

  chartEl.addEventListener("pointerdown", onPointerDown);
  chartEl.addEventListener("pointermove", onPointerMove);
  chartEl.addEventListener("pointerup", onPointerUp);
  chartEl.addEventListener("pointercancel", onPointerUp);
  chartEl.addEventListener("click", onClick);
  chartEl.addEventListener("keydown", onKey);
  clear.addEventListener("click", onClear);
  ro.observe(figure);
  enableControls(figure);
  draw();
  return () => {
    sched.cancel();
    ro.disconnect();
    chartEl.removeEventListener("pointerdown", onPointerDown);
    chartEl.removeEventListener("pointermove", onPointerMove);
    chartEl.removeEventListener("pointerup", onPointerUp);
    chartEl.removeEventListener("pointercancel", onPointerUp);
    chartEl.removeEventListener("click", onClick);
    chartEl.removeEventListener("keydown", onKey);
    clear.removeEventListener("click", onClear);
  };
}
