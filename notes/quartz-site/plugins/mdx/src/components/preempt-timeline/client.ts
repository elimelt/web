// Browser side of the preemption-model figure: moves the wakeup and redraws
// the rows, or switches the measured plot between iovec sizes.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { num } from "../../shared/format";
import { chartHtml, plotHtml, statsHtml, tableHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pmt");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const offs: (() => void)[] = [];
  if (s.scenario === "measured") {
    const plot = parts.part("plot"), stats = parts.part("stats");
    const buttons = [...figure.querySelectorAll<HTMLButtonElement>("button.pmt-size")];
    buttons.forEach((b, i) => {
      const on = () => {
        s.size = i;
        buttons.forEach((o, j) => o.setAttribute("aria-pressed", String(j === i)));
        plot.innerHTML = plotHtml(s);
        stats.innerHTML = statsHtml(s);
      };
      b.addEventListener("click", on);
      offs.push(() => b.removeEventListener("click", on));
    });
  } else {
    const chart = parts.part("chart"), table = parts.part("table");
    const input = parts.input("wake"), out = parts.output("wake");
    const sched = frameScheduler(() => {
      chart.innerHTML = chartHtml(s);
      table.innerHTML = tableHtml(s);
    });
    const on = () => {
      s.wake = Number(input.value);
      out.textContent = s.wake >= 1000 ? `${num(s.wake / 1000, 2)} ms` : `${s.wake} µs`;
      sched.schedule();
    };
    input.addEventListener("input", on);
    offs.push(() => input.removeEventListener("input", on), () => sched.cancel());
  }
  enableControls(figure);
  return () => offs.forEach((f) => f());
}
