// Browser side of the row-reduction stepper. The page already holds step 0 of
// the preset; this enables the controls, recomputes the reduction when the
// matrix, the pivot rule or the arithmetic changes, and redraws every step.

import { lookup } from "../../shared/dom";
import { PRESETS, opLabel, parseEntry, startPreset, type Arith, type Rule } from "./model";
import { initialView, invalidMessage, makeView, matrix, result, resultTone, stepLabel, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rr");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const sel = (name: string) => figure.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
  const preset = sel("preset");
  const rule = sel("rule");
  const arith = sel("arith");
  let view: View = initialView(startPreset(figure.dataset.preset));
  let typed = view.texts.map((r) => r.slice());
  let invalid = typed.map((r) => r.map(() => false));

  const draw = (withMatrix = true) => {
    const { run, k } = view;
    const active = document.activeElement;
    if (withMatrix) part("matrix").innerHTML = matrix(run, k, typed, invalid, true);
    part("step").textContent = stepLabel(run, k);
    part("op").textContent = opLabel(run.steps[k].op, run.arith);
    part("note").textContent = run.steps[k].note;
    const res = part("result");
    const bad = k === 0 ? invalid.flatMap((r, i) => r.flatMap((x, j) => (x ? [[i, j]] : []))) : [];
    if (bad.length) {
      res.textContent = invalidMessage(bad[0][0], bad[0][1], invalid[0].length);
      res.dataset.tone = "bad";
    } else {
      res.textContent = result(run, k, view.exact);
      res.dataset.tone = resultTone(run, k, view.exact);
    }
    const last = run.steps.length - 1;
    button("next").disabled = k >= last || bad.length > 0;
    button("end").disabled = k >= last || bad.length > 0;
    button("back").disabled = k === 0;
    button("reset").disabled = k === 0;
    if (active instanceof HTMLButtonElement && active.disabled) (button("next").disabled ? button("back") : button("next")).focus();
  };

  const recompute = () => {
    view = makeView(view.texts, rule.value as Rule, arith.value as Arith, 0);
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>(".rr-bar button");
    if (!b) return;
    const last = view.run.steps.length - 1;
    if (b.name === "next" && view.k < last) view = { ...view, k: view.k + 1 };
    else if (b.name === "back" && view.k > 0) view = { ...view, k: view.k - 1 };
    else if (b.name === "end") view = { ...view, k: last };
    else if (b.name === "reset") view = { ...view, k: 0 };
    draw();
  };
  const onPreset = () => {
    const p = PRESETS[preset.value];
    if (!p) return;
    rule.value = p.rule;
    arith.value = p.arith;
    view = initialView(preset.value);
    typed = view.texts.map((r) => r.slice());
    invalid = typed.map((r) => r.map(() => false));
    draw();
  };
  const onOption = () => {
    recompute();
    draw();
  };
  const onInput = (event: Event) => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement) || el.dataset.i === undefined) return;
    const i = Number(el.dataset.i);
    const j = Number(el.dataset.j);
    typed[i][j] = el.value;
    const v = parseEntry(el.value);
    invalid[i][j] = v === null;
    if (v === null) {
      el.setAttribute("aria-invalid", "true");
      draw(false);
      return;
    }
    el.removeAttribute("aria-invalid");
    const texts = view.texts.map((r) => r.slice());
    texts[i][j] = el.value;
    view = { ...view, texts };
    preset.value = "custom";
    recompute();
    draw(false);
  };
  const onSubmit = (event: Event) => event.preventDefault();

  figure.addEventListener("click", onClick);
  figure.addEventListener("input", onInput);
  figure.addEventListener("submit", onSubmit);
  preset.addEventListener("change", onPreset);
  rule.addEventListener("change", onOption);
  arith.addEventListener("change", onOption);
  for (const s of [preset, rule, arith]) s.disabled = false;
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("submit", onSubmit);
    preset.removeEventListener("change", onPreset);
    rule.removeEventListener("change", onOption);
    arith.removeEventListener("change", onOption);
  };
}
