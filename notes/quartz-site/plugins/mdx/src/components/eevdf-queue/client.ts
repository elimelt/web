// Browser side of the EEVDF figure: switches the probe's slice and work,
// steps through the probe's wakeups and redraws the panels.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { firstLate, plotHtml, queueHtml, reasonHtml, runFor, statsHtml, timelineHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.eq");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const timeline = parts.part("timeline"), queue = parts.part("queue"), reason = parts.part("reason");
  const plot = parts.part("plot"), stats = parts.part("stats");
  const input = parts.input("wake"), out = parts.output("wake"), next = parts.button("next");
  const sliceBtns = [...figure.querySelectorAll<HTMLButtonElement>("button[data-slice]")];
  const workBtns = [...figure.querySelectorAll<HTMLButtonElement>("button[data-work]")];
  const offs: (() => void)[] = [];

  const drawWake = () => {
    input.value = String(s.wake);
    out.textContent = String(s.wake + 1);
    timeline.innerHTML = timelineHtml(s);
    queue.innerHTML = queueHtml(s);
    reason.innerHTML = reasonHtml(s);
  };
  const sched = frameScheduler(drawWake);
  const drawAll = () => {
    sliceBtns.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.slice) === s.slice)));
    workBtns.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.work) === s.work)));
    s.wake = firstLate(runFor(s.slice, s.work));
    drawWake();
    plot.innerHTML = plotHtml(s);
    stats.innerHTML = statsHtml(s);
  };
  const listen = (el: HTMLElement, ev: string, fn: () => void) => {
    el.addEventListener(ev, fn);
    offs.push(() => el.removeEventListener(ev, fn));
  };
  sliceBtns.forEach((b) => listen(b, "click", () => { s.slice = Number(b.dataset.slice); drawAll(); }));
  workBtns.forEach((b) => listen(b, "click", () => { s.work = Number(b.dataset.work); drawAll(); }));
  listen(input, "input", () => { s.wake = Number(input.value); out.textContent = String(s.wake + 1); sched.schedule(); });
  listen(next, "click", () => { s.wake = firstLate(runFor(s.slice, s.work), s.wake); drawWake(); });
  offs.push(() => sched.cancel());
  enableControls(figure);
  return () => offs.forEach((f) => f());
}
