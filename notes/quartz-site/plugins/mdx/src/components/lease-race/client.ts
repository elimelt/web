// Browser side of the lease race stepper: the scenario and protocol buttons
// pick a precomputed trace of the model, and Back/Step/Reset move through it.

import { enableControls, lookup } from "../../shared/dom";
import { modeKey, scenarioKey, trace, type Trace } from "./model";
import { ariaLabel, count, log, note, state } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lsrc");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let scenario = scenarioKey(figure.dataset.scenario);
  let mode = modeKey(figure.dataset.mode);
  let t: Trace = trace(scenario, mode);
  let pos = 0;

  const draw = () => {
    part("state").innerHTML = state(t, pos);
    part("log").innerHTML = log(t, pos);
    const n = note(t, pos);
    part("note").textContent = n.text;
    part("note").dataset.tone = n.tone;
    part("count").textContent = count(t, pos);
    figure.setAttribute("aria-label", ariaLabel(t));
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name=scenario]")) b.setAttribute("aria-pressed", String(b.value === scenario));
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name=mode]")) b.setAttribute("aria-pressed", String(b.value === mode));
    button("back").disabled = pos === 0;
    button("reset").disabled = pos === 0;
    button("step").disabled = pos >= t.steps.length;
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "scenario" || b.name === "mode") {
      if (b.name === "scenario") scenario = scenarioKey(b.value);
      else mode = modeKey(b.value);
      t = trace(scenario, mode);
      pos = 0;
    } else if (b.name === "step") pos = Math.min(pos + 1, t.steps.length);
    else if (b.name === "back") pos = Math.max(pos - 1, 0);
    else if (b.name === "reset") pos = 0;
    else return;
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
