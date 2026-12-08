// Browser side of the decode batching figure: the two sliders rerun the
// simulation for both policies and redraw the chart and the table.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { BMAXES, RATES, bmaxLabel, chart, rateLabel, run, table, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.db");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const rate = input("rate");
  const bmax = input("bmax");
  const read = (): State => ({ rate: RATES[+rate.value], bmax: BMAXES[+bmax.value] });

  const { schedule, cancel } = frameScheduler(() => {
    const state = read();
    const r = run(state);
    part("chart").innerHTML = chart(state, r);
    part("table").innerHTML = table(r);
  });
  const onInput = () => {
    const state = read();
    output("rate-out").value = rateLabel(state.rate);
    output("bmax-out").value = bmaxLabel(state.bmax);
    rate.setAttribute("aria-valuetext", rateLabel(state.rate));
    bmax.setAttribute("aria-valuetext", bmaxLabel(state.bmax));
    schedule();
  };
  rate.addEventListener("input", onInput);
  bmax.addEventListener("input", onInput);
  enableControls(figure);
  return () => {
    cancel();
    rate.removeEventListener("input", onInput);
    bmax.removeEventListener("input", onInput);
  };
}
