// Browser side of the CFS bandwidth figure: the slider moves the start of the
// burst relative to the period refill and redraws the timeline and readout.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { num } from "../../shared/format";
import { chartHtml, readoutHtml, type FigState } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.cft");
  if (!figure) return () => {};
  const s: FigState = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const chart = parts.part("chart"), readout = parts.part("readout");
  const input = parts.input("phase"), out = parts.output("phase");
  const sched = frameScheduler(() => {
    chart.innerHTML = chartHtml(s);
    readout.innerHTML = readoutHtml(s);
  });
  const on = () => {
    s.phase = Number(input.value);
    out.textContent = `${num(s.phase, s.phase < 10 ? 1 : 0)} ms after a refill`;
    sched.schedule();
  };
  input.addEventListener("input", on);
  enableControls(figure);
  return () => {
    input.removeEventListener("input", on);
    sched.cancel();
  };
}
