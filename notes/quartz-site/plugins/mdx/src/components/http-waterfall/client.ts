// Browser side of the http-waterfall figure: the buttons choose the data
// (recorded page loads or the model), the round trip, the link rate and the
// HTTP/1.x connection limit; the slider sets the model's object count. The
// chart and readout are redrawn with the build's functions.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { chart, readout, type Src, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.hw");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const ds = figure.dataset;
  const s: State = { src: ds.src as Src, rtt: Number(ds.rtt), rate: Number(ds.rate), k: Number(ds.k), n: Number(ds.n) };
  const slider = input("n");
  const out = output("n-out");
  const sliderBox = part("n-slider");
  const buttons = [...figure.querySelectorAll<HTMLButtonElement>(".hw-group button")];
  const value = (b: HTMLButtonElement) => b.dataset.src ?? b.dataset.rtt ?? b.dataset.rate ?? b.dataset.k ?? "";
  const current = (b: HTMLButtonElement) =>
    String(b.dataset.src !== undefined ? s.src : b.dataset.rtt !== undefined ? s.rtt : b.dataset.rate !== undefined ? s.rate : s.k);
  const { schedule, cancel } = frameScheduler(() => {
    s.n = Number(slider.value);
    out.value = String(s.n);
    slider.setAttribute("aria-valuetext", `${s.n} objects`);
    sliderBox.hidden = s.src !== "model";
    for (const b of buttons) b.setAttribute("aria-pressed", String(current(b) === value(b)));
    part("chart").innerHTML = chart(s);
    part("readout").innerHTML = readout(s);
  });
  const cleanups: (() => void)[] = [];
  for (const b of buttons) {
    const onClick = () => {
      if (b.dataset.src !== undefined) s.src = b.dataset.src as Src;
      else if (b.dataset.rtt !== undefined) s.rtt = Number(b.dataset.rtt);
      else if (b.dataset.rate !== undefined) s.rate = Number(b.dataset.rate);
      else s.k = Number(b.dataset.k);
      schedule();
    };
    b.addEventListener("click", onClick);
    cleanups.push(() => b.removeEventListener("click", onClick));
  }
  slider.addEventListener("input", schedule);
  cleanups.push(() => slider.removeEventListener("input", schedule), cancel);
  schedule();
  enableControls(figure);
  return () => cleanups.forEach((c) => c());
}
