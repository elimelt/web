// Browser side of the scheduler trace replay: step through the recorded
// events with the buttons or the slider, and switch recordings.

import { enableControls, lookup } from "../../shared/dom";
import { PRESETS } from "./model";
import { chart, eventText, legend, panel, stepLabel, stepsOf, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.tt");
  if (!figure) return () => {};
  const { part, button, input, output } = lookup(figure);
  const preset = figure.dataset.preset && figure.dataset.preset in PRESETS ? figure.dataset.preset : "trace";
  const v: View = { preset, mode: 0, step: 0 };
  const nModes = PRESETS[preset].scenarios.length;
  const slider = input("step");

  const draw = () => {
    const n = stepsOf(v).length;
    v.step = Math.min(Math.max(v.step, 0), n);
    part("chart").innerHTML = chart(v);
    part("legend").innerHTML = legend(v);
    part("panel").innerHTML = panel(v);
    const t = eventText(v);
    part("head").textContent = t.head;
    part("body").textContent = t.body;
    part("step").textContent = t.step;
    slider.max = String(n);
    slider.value = String(v.step);
    slider.setAttribute("aria-valuetext", `Event ${v.step} of ${n}`);
    output("step").value = stepLabel(v);
    button("prev").disabled = v.step === 0;
    button("next").disabled = v.step === n;
    for (let i = 0; i < nModes && nModes > 1; i++) button(`mode-${i}`).setAttribute("aria-pressed", String(i === v.mode));
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name === "prev") v.step -= 1;
    else if (b.name === "next") v.step += 1;
    else if (b.name.startsWith("mode-")) {
      v.mode = Number(b.name.slice(5));
      v.step = 0;
    } else return;
    draw();
  };
  const onInput = () => {
    v.step = Number(slider.value);
    draw();
  };

  figure.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
  };
}
