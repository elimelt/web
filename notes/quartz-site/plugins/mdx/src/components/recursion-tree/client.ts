// Browser side of the recursion-tree figure: the preset buttons pick the
// recurrence and its algorithm, the slider picks n = 2^L, and every change
// reruns the algorithm and redraws the rows and the reading underneath.

import { enableControls, frameScheduler, instancePrefix, lookup } from "../../shared/dom";
import { measure, presetFor, type Counts, type Preset } from "./model";
import { esc } from "../../shared/format";
import { clampLog, describeRun, formula, legend, rows, sizeText, verdict } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rtree");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const slider = input("log");
  const levels = part("levels");
  levels.id = instancePrefix("rtree-levels");
  slider.setAttribute("aria-controls", levels.id);
  const buttons = [...figure.querySelectorAll<HTMLButtonElement>('button[name="preset"]')];

  let preset: Preset = presetFor(figure.dataset.preset);
  let L = clampLog(preset, figure.dataset.log);
  const cache = new Map<string, Counts | null>();
  const run = (p: Preset, l: number) => {
    const key = `${p.key}:${l}`;
    if (!cache.has(key)) cache.set(key, measure(p, l));
    return cache.get(key) ?? null;
  };

  const { schedule, cancel } = frameScheduler(() => {
    const counts = run(preset, L);
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.key === preset.key));
    slider.max = String(preset.maxLog);
    slider.value = String(L);
    output("n").textContent = sizeText(preset, L);
    part("formula").innerHTML = `<b>${formula(preset)}</b> <span>${esc(describeRun(preset, 2 ** L))}</span>`;
    part("legend").innerHTML = legend(preset, counts);
    levels.innerHTML = rows(preset, L, counts);
    part("verdict").innerHTML = verdict(preset, L, counts);
    figure.dataset.preset = preset.key;
    figure.dataset.log = String(L);
  });

  const onPreset = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="preset"]');
    if (!b) return;
    preset = presetFor(b.dataset.key);
    L = clampLog(preset, L);
    schedule();
  };
  const onSlide = () => {
    L = clampLog(preset, slider.value);
    schedule();
  };

  figure.addEventListener("click", onPreset);
  slider.addEventListener("input", onSlide);
  enableControls(figure);
  return () => {
    cancel();
    figure.removeEventListener("click", onPreset);
    slider.removeEventListener("input", onSlide);
  };
}
