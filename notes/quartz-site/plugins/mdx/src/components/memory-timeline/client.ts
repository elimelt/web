// Browser side of the memory timeline: switches the recorded run when the
// checkpointing mode or batch shape changes, and moves the cursor with the
// slider or the pointer.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { run, type Mode, type Shape } from "./model";
import { chartSvg, readoutHtml, summaryHtml, type State } from "./render";

const W = 680;
const ML = 46;
const MR = 10;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.mt");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const chart = parts.part("chart");
  const readout = parts.part("readout");
  const summary = parts.part("summary");
  const slider = parts.input("cursor");
  let full = true;
  const sched = frameScheduler(() => {
    if (full) {
      chart.innerHTML = chartSvg(s);
      summary.innerHTML = summaryHtml(s);
      full = false;
    } else {
      // Only the cursor moved: redraw the chart anyway (it is small), keeping one code path.
      chart.innerHTML = chartSvg(s);
    }
    readout.innerHTML = readoutHtml(s);
  });
  const buttons = Array.from(figure.querySelectorAll<HTMLButtonElement>(".mt-controls button"));
  const onButton = (e: Event) => {
    const b = e.currentTarget as HTMLButtonElement;
    if (b.name === "mode") s.mode = b.value as Mode;
    else s.shape = b.value as Shape;
    for (const o of buttons) if (o.name === b.name) o.setAttribute("aria-pressed", String(o === b));
    const r = run(s.shape, s.mode);
    s.cursor = r.peakIndex;
    slider.max = String(r.events - 1);
    slider.value = String(s.cursor);
    full = true;
    sched.schedule();
  };
  const onSlider = () => {
    s.cursor = Number(slider.value);
    sched.schedule();
  };
  const onPointer = (e: PointerEvent) => {
    const svg = chart.querySelector("svg");
    if (!svg) return;
    const pt = svgPoint(svg, e);
    if (!pt) return;
    const r = run(s.shape, s.mode);
    const frac = Math.min(1, Math.max(0, (pt.x - ML) / (W - ML - MR)));
    s.cursor = Math.round(frac * (r.events - 1));
    slider.value = String(s.cursor);
    sched.schedule();
  };
  for (const b of buttons) b.addEventListener("click", onButton);
  slider.addEventListener("input", onSlider);
  chart.addEventListener("pointermove", onPointer);
  chart.addEventListener("pointerdown", onPointer);
  enableControls(figure);
  return () => {
    sched.cancel();
    for (const b of buttons) b.removeEventListener("click", onButton);
    slider.removeEventListener("input", onSlider);
    chart.removeEventListener("pointermove", onPointer);
    chart.removeEventListener("pointerdown", onPointer);
  };
}
