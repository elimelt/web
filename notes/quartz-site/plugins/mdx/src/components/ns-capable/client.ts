// Browser side of the user-namespace capability walk: pick a caller and an
// operation, then step through the kernel's checks. The answer is shown at
// once; the steps reveal how the kernel reaches it.

import { enableControls, instancePrefix, lookup } from "../../shared/dom";
import { PRESETS, presetKey, run, type Outcome } from "./model";
import { answer, cred, stepLabel, stepRows, treeSvg } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.nsc");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const callerSel = figure.querySelector<HTMLSelectElement>('select[name="caller"]');
  const opSel = figure.querySelector<HTMLSelectElement>('select[name="op"]');
  if (!callerSel || !opSel) return () => {};
  const p = PRESETS.find((x) => x.key === presetKey(figure.dataset.preset))!;
  // A reload or Back can restore the selects; start from what they show.
  let o: Outcome = run(callerSel.value || p.caller, opSel.value || p.op);
  let step = 0;

  const steps = part("steps");
  steps.id = instancePrefix("nsc-steps");
  for (const name of ["reset", "step", "all"]) button(name).setAttribute("aria-controls", steps.id);

  const draw = () => {
    part("answer").innerHTML = answer(o);
    part("tree").innerHTML = treeSvg(o, step);
    part("cred").innerHTML = cred(o);
    steps.innerHTML = stepRows(o, step);
    output("step").value = stepLabel(o, step);
    const end = o.steps.length - 1;
    button("reset").disabled = step === 0;
    button("step").disabled = button("all").disabled = step === end;
  };

  const restart = () => {
    o = run(callerSel.value, opSel.value);
    step = 0;
    draw();
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const end = o.steps.length - 1;
    if (b.name === "reset") step = 0;
    else if (b.name === "step") step = Math.min(end, step + 1);
    else if (b.name === "all") step = end;
    else return;
    draw();
  };

  figure.addEventListener("click", onClick);
  callerSel.addEventListener("change", restart);
  opSel.addEventListener("change", restart);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    callerSel.removeEventListener("change", restart);
    opSel.removeEventListener("change", restart);
  };
}
