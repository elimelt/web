// Browser side of the autodiff stepper. The page already holds step 0 of the
// preset; this enables the controls and redraws after each step, mode switch,
// output change or new set of weights.

import { frameScheduler, lookup } from "../../shared/dom";
import { endOfPass, startMode, startOutput, stateAt, type Mode, type Output } from "./model";
import { chain, headlineHtml, jacobianPanel, makeView, progress, sizer, startSeed, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ad");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="output"]')!;
  let view: View = makeView(startMode(figure.dataset.mode), startOutput(figure.dataset.output), startSeed(figure.dataset.seed));

  let sized = view.run;
  const draw = () => {
    const { run, k } = view;
    if (run !== sized) {
      part("sizer").innerHTML = sizer(run);
      sized = run;
    }
    const st = stateAt(run, k);
    const active = document.activeElement;
    part("chain").innerHTML = chain(run, st);
    part("jac").innerHTML = jacobianPanel(run, st);
    part("headline").innerHTML = headlineHtml(run, st);
    part("progress").textContent = progress(run, st);
    const end = k >= run.steps.length;
    button("step").disabled = end;
    button("pass").disabled = end;
    button("reset").disabled = k === 0;
    for (const m of ["forward", "reverse"] as Mode[]) button(m).setAttribute("aria-pressed", String(m === view.mode));
    figure.dataset.mode = view.mode;
    if (active instanceof HTMLButtonElement && active.disabled) button("reset").focus();
  };
  const sched = frameScheduler(draw);

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b) || b.disabled) return;
    const n = view.run.steps.length;
    if (b.name === "step") view = { ...view, k: Math.min(n, view.k + 1) };
    else if (b.name === "pass") view = { ...view, k: endOfPass(view.run, view.k) };
    else if (b.name === "reset") view = { ...view, k: 0 };
    else if (b.name === "seed") view = makeView(view.mode, view.output, view.seed + 1);
    else if (b.name === "forward" || b.name === "reverse") view = makeView(b.name, view.output, view.seed);
    else return;
    sched.schedule();
  };
  const onOutput = () => {
    view = makeView(view.mode, select.value as Output, view.seed);
    sched.schedule();
  };

  figure.addEventListener("click", onClick);
  select.addEventListener("change", onOutput);
  for (const b of figure.querySelectorAll<HTMLButtonElement>("button")) b.disabled = false;
  select.disabled = false;
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onOutput);
    sched.cancel();
  };
}
