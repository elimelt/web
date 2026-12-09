// Browser side of the AllReduce chooser: the buttons pick a system, the
// slider picks the number of nodes (or processes), and the chart, readout and
// labels are recomputed from the model.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { PRESETS, presetKey, type PresetKey } from "./model";
import { chart, countLabel, readout } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rcoll");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const slider = input("count");
  let key: PresetKey = presetKey(figure.dataset.preset);
  // A restored form state may hold another slider position; read it before drawing.
  const counts = () => PRESETS[key].counts;
  const clampIdx = (i: number) => Math.min(Math.max(Math.round(i), 0), counts().length - 1);
  let count = counts()[clampIdx(Number(slider.value))];

  const { schedule, cancel } = frameScheduler(() => {
    const label = countLabel(key, count);
    figure.dataset.preset = key;
    part("plot").innerHTML = chart(key, count);
    part("readout").innerHTML = readout(key, count);
    part("note").textContent = PRESETS[key].note;
    part("what").textContent = key === "loopback" ? "Processes" : "Nodes";
    const dotkey = part("dotkey");
    dotkey.style.visibility = key === "loopback" ? "visible" : "hidden";
    dotkey.setAttribute("aria-hidden", String(key !== "loopback"));
    output("count").textContent = label;
    slider.max = String(counts().length - 1);
    slider.value = String(counts().indexOf(count));
    slider.setAttribute("aria-valuetext", label);
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="preset"]')) b.setAttribute("aria-pressed", String(b.value === key));
  });

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="preset"]');
    if (!b) return;
    const next = presetKey(b.value);
    if (next === key) return;
    key = next;
    count = PRESETS[key].start;
    schedule();
  };
  const onInput = () => {
    count = counts()[clampIdx(Number(slider.value))];
    schedule();
  };

  figure.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  enableControls(figure);
  schedule();
  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
  };
}
