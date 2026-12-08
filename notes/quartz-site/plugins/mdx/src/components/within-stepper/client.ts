// Browser side of the within-stepper: step through an evaluation, or switch
// to another of the three.

import { enableControls, instancePrefix, lookup } from "../../shared/dom";
import { esc } from "../../shared/format";
import { MODES, type Mode } from "./model";
import { graphSvg, stateFor, stepLabel, tableHtml, tallyHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ws");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const ids = instancePrefix("ws");
  let state: State = stateFor(figure.dataset.mode, ids);

  const draw = () => {
    const s = state.steps[state.step];
    const last = state.steps.length - 1;
    part("graph").innerHTML = graphSvg(state);
    part("table").innerHTML = tableHtml(state);
    part("result").textContent = s.result;
    part("tally").innerHTML = tallyHtml(state);
    part("narration").innerHTML = esc(s.text);
    output("step").value = stepLabel(state);
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === last;
    for (const m of MODES) button(m).setAttribute("aria-pressed", String(state.mode === m));
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const last = state.steps.length - 1;
    switch (b.name) {
      case "first":
        state.step = 0;
        break;
      case "prev":
        state.step = Math.max(0, state.step - 1);
        break;
      case "next":
        state.step = Math.min(last, state.step + 1);
        break;
      case "last":
        state.step = last;
        break;
      default:
        if (!MODES.includes(b.name as Mode)) return;
        state = stateFor(b.name, ids);
        figure.dataset.mode = state.mode;
    }
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
