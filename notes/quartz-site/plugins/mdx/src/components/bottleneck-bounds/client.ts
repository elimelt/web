// Browser side of the bottleneck-bounds figure: reads the sliders, recomputes
// the bounds and the MVA curve, and redraws the chart and the table.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { num } from "../../shared/format";
import { chart, configFor, paramsOf, table, type Params, type ViewKind } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.bb");
  if (!figure) return () => {};
  const { input, output, part } = lookup(figure);
  const names = ["cpu", "io", "workers", "think"] as const;
  const sliders = Object.fromEntries(names.map((n) => [n, input(n)])) as Record<(typeof names)[number], HTMLInputElement>;
  let c = configFor(figure.dataset.preset);
  let kind: ViewKind = figure.dataset.view === "r" ? "r" : "x";
  const read = (): Params => ({
    cpu: Number(sliders.cpu.value),
    io: Number(sliders.io.value),
    workers: Number(sliders.workers.value),
    think: Number(sliders.think.value),
  });
  const draw = () => {
    const p = read();
    output("cpu-out").value = num(p.cpu, 2);
    output("io-out").value = num(p.io, 2);
    output("workers-out").value = String(p.workers);
    output("think-out").value = num(p.think, 1);
    part("chart").innerHTML = chart(c, p, kind);
    part("table").innerHTML = table(c, p);
  };
  const { schedule, cancel } = frameScheduler(draw);
  const presetButtons = [...figure.querySelectorAll<HTMLButtonElement>("button[data-key]")];
  const viewButtons = [...figure.querySelectorAll<HTMLButtonElement>("button[data-view]")];
  const pickPreset = (e: Event) => {
    const b = e.currentTarget as HTMLButtonElement;
    c = configFor(b.dataset.key);
    for (const o of presetButtons) o.setAttribute("aria-pressed", String(o === b));
    const p = paramsOf(c);
    sliders.cpu.value = String(p.cpu);
    sliders.io.value = String(p.io);
    sliders.workers.value = String(p.workers);
    sliders.think.value = String(p.think);
    schedule();
  };
  const pickView = (e: Event) => {
    const b = e.currentTarget as HTMLButtonElement;
    kind = b.dataset.view === "r" ? "r" : "x";
    for (const o of viewButtons) o.setAttribute("aria-pressed", String(o === b));
    schedule();
  };
  for (const b of presetButtons) b.addEventListener("click", pickPreset);
  for (const b of viewButtons) b.addEventListener("click", pickView);
  for (const s of Object.values(sliders)) s.addEventListener("input", schedule);
  enableControls(figure);
  draw();
  return () => {
    for (const b of presetButtons) b.removeEventListener("click", pickPreset);
    for (const b of viewButtons) b.removeEventListener("click", pickView);
    for (const s of Object.values(sliders)) s.removeEventListener("input", schedule);
    cancel();
  };
}
