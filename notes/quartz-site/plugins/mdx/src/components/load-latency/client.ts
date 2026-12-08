// Browser side of the load-latency figure: the distribution and statistic
// buttons and the load slider redraw the chart and the readout.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { num } from "../../shared/format";
import { serviceFor, statFor } from "./model";
import { chart, loadsFor, readout } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ll");
  if (!figure) return () => {};
  const { input, output, part } = lookup(figure);
  const slider = input("load");
  let svc = serviceFor(figure.dataset.dist);
  let stat = statFor(figure.dataset.stat);
  const draw = () => {
    const loads = loadsFor(svc);
    slider.max = String(Math.max(loads.length - 1, 0));
    const sel = Math.min(Number(slider.value), loads.length - 1);
    const rho = num(loads[sel]?.rho ?? 0, 2);
    output("load-out").value = rho;
    slider.setAttribute("aria-valuetext", rho);
    part("chart").innerHTML = chart(svc, stat, sel);
    part("readout").innerHTML = readout(svc, stat, sel);
  };
  const { schedule, cancel } = frameScheduler(draw);
  const distButtons = [...figure.querySelectorAll<HTMLButtonElement>("button[data-dist]")];
  const statButtons = [...figure.querySelectorAll<HTMLButtonElement>("button[data-stat]")];
  const pickDist = (e: Event) => {
    const b = e.currentTarget as HTMLButtonElement;
    svc = serviceFor(b.dataset.dist);
    for (const o of distButtons) o.setAttribute("aria-pressed", String(o === b));
    schedule();
  };
  const pickStat = (e: Event) => {
    const b = e.currentTarget as HTMLButtonElement;
    stat = statFor(b.dataset.stat);
    for (const o of statButtons) o.setAttribute("aria-pressed", String(o === b));
    schedule();
  };
  for (const b of distButtons) b.addEventListener("click", pickDist);
  for (const b of statButtons) b.addEventListener("click", pickStat);
  slider.addEventListener("input", schedule);
  enableControls(figure);
  return () => {
    for (const b of distButtons) b.removeEventListener("click", pickDist);
    for (const b of statButtons) b.removeEventListener("click", pickStat);
    slider.removeEventListener("input", schedule);
    cancel();
  };
}
