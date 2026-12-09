// Browser side of the Naive Bayes evidence figure: rescores the text whenever
// it is edited, another example is picked, or the smoothing constant moves.

import recorded from "../../../../../../content/ml/nlp/reading/classification-experiments/nb-figure.json";
import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { buildModel, explain, type Data } from "./model";
import { K_STEPS, PRESETS } from "./presets";
import { kLabel, more, rows, total, verdict } from "./view";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.nbay");
  if (!figure) return () => {};
  const m = buildModel(recorded as unknown as Data);
  const { input, output, part } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form")!;
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  const box = figure.querySelector<HTMLTextAreaElement>('textarea[name="text"]')!;
  const slider = input("k");

  const draw = () => {
    const kIndex = Math.min(K_STEPS.length - 1, Math.max(0, Math.round(Number(slider.value)) || 0));
    const k = K_STEPS[kIndex];
    output("k-out").value = kLabel(k);
    slider.setAttribute("aria-valuetext", `alpha = ${kLabel(k)}`);
    const e = explain(m, box.value, k);
    part("rows").innerHTML = rows(e);
    part("total").innerHTML = total(e);
    part("more").innerHTML = more(e, m.words.length);
    part("verdict").innerHTML = verdict(e);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onInput = (event: Event) => {
    const t = event.target;
    if (t === select) {
      const i = Number(select.value);
      if (i >= 0 && PRESETS[i] !== undefined) box.value = PRESETS[i];
    } else if (t === box) {
      const i = PRESETS.indexOf(box.value);
      select.value = String(i);
    }
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  // The browser may have restored a previous edit or slider position on reload:
  // draw from the controls' current values, keeping the select consistent.
  select.value = String(PRESETS.indexOf(box.value));
  form.addEventListener("input", onInput);
  form.addEventListener("change", onInput);
  form.addEventListener("submit", onSubmit);
  enableControls(figure);
  box.disabled = false;
  draw();
  return () => {
    form.removeEventListener("input", onInput);
    form.removeEventListener("change", onInput);
    form.removeEventListener("submit", onSubmit);
    cancel();
  };
}
