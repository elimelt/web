// Browser side of the simplex stepper. The page already holds the first
// dictionary of the preset; this enables the controls, re-solves when the
// pivot rule or the objective changes, and redraws after every step.

import { frameScheduler, instancePrefix, lookup } from "../../shared/dom";
import { DIRECTIONS, presets, solve, startPreset, type Rule } from "./model";
import { dictionary, headline, initialView, objectiveLabel, stepLabel, svg } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sx");
  if (!figure) return () => {};
  const key = startPreset(figure.dataset.preset);
  const box = presets[key].box;
  const { part, button, output, input } = lookup(figure);
  const rule = figure.querySelector<HTMLSelectElement>('select[name="rule"]')!;
  const dir = input("dir");
  const prefix = instancePrefix("sx");
  let view = initialView(key);

  // Marker ids are page-global; give this copy its own. Only the id and its
  // url() references change, so the sx-head-* classes keep their theme fills.
  const uniq = (html: string): string =>
    html.replace(/id="sx-head-/g, `id="${prefix}-head-`).replace(/url\(#sx-head-/g, `url(#${prefix}-head-`);

  const draw = () => {
    const { run, k } = view;
    const active = document.activeElement;
    part("plot").innerHTML = uniq(svg(run, k, box));
    part("dict").innerHTML = dictionary(run, k);
    const h = headline(run, k);
    part("headline").textContent = h.text;
    part("headline").dataset.tone = h.tone;
    part("step").textContent = stepLabel(run, k);
    output("c").textContent = objectiveLabel(view.lp.c);
    button("next").disabled = k >= run.steps.length - 1;
    button("back").disabled = k === 0;
    button("reset").disabled = k === 0;
    if (active instanceof HTMLButtonElement && active.disabled) (button("next").disabled ? button("reset") : button("next")).focus();
  };
  const sched = frameScheduler(draw);

  const resolve = (toEnd: boolean) => {
    const run = solve(view.lp, view.rule);
    view = { ...view, run, k: toEnd ? run.steps.length - 1 : 0 };
    sched.schedule();
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>(".sx-bar button");
    if (!b) return;
    if (b.name === "next" && view.k < view.run.steps.length - 1) view = { ...view, k: view.k + 1 };
    else if (b.name === "back" && view.k > 0) view = { ...view, k: view.k - 1 };
    else if (b.name === "reset") view = { ...view, k: 0 };
    draw();
  };
  const onRule = () => {
    view = { ...view, rule: rule.value as Rule };
    resolve(false);
  };
  const onDir = () => {
    const [a, b] = DIRECTIONS[Number(dir.value)];
    view = { ...view, lp: { ...view.lp, c: [a, b] } };
    resolve(true);
  };
  const onSubmit = (event: Event) => event.preventDefault();

  figure.addEventListener("click", onClick);
  rule.addEventListener("change", onRule);
  dir.addEventListener("input", onDir);
  figure.addEventListener("submit", onSubmit);
  rule.disabled = false;
  dir.disabled = false;
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    rule.removeEventListener("change", onRule);
    dir.removeEventListener("input", onDir);
    figure.removeEventListener("submit", onSubmit);
    sched.cancel();
  };
}
