// Browser side of the pod lifecycle timeline: the buttons choose which run's
// pods are drawn and in which order, and the chart and table are redrawn.

import { enableControls, frameScheduler } from "../../shared/dom";
import { chartHtml, readoutHtml, type FigState } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pst");
  if (!figure) return () => {};
  const s: FigState = JSON.parse(figure.dataset.state ?? "{}");
  const chart = figure.querySelector<HTMLElement>('[data-part="chart"]');
  const readout = figure.querySelector<HTMLElement>('[data-part="readout"]');
  if (!chart || !readout) return () => {};
  const runButtons = Array.from(figure.querySelectorAll<HTMLButtonElement>("button[data-run]"));
  const orderButtons = Array.from(figure.querySelectorAll<HTMLButtonElement>("button[data-order]"));
  const sched = frameScheduler(() => {
    chart.innerHTML = chartHtml(s);
    readout.innerHTML = readoutHtml(s);
    for (const b of runButtons) b.setAttribute("aria-pressed", String(Number(b.dataset.run) === s.run));
    for (const b of orderButtons) b.setAttribute("aria-pressed", String(b.dataset.order === s.order));
  });
  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.run !== undefined) s.run = Number(b.dataset.run);
    if (b.dataset.order !== undefined) s.order = b.dataset.order === "trial" ? "trial" : "total";
    sched.schedule();
  };
  figure.addEventListener("click", onClick);
  enableControls(figure);
  return () => {
    figure.removeEventListener("click", onClick);
    sched.cancel();
  };
}
