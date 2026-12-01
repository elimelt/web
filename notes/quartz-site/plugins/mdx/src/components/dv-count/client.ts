// Browser side of the count-to-infinity figure: step through the rounds and
// switch the split-horizon rule.

import { enableControls, lookup } from "../../shared/dom";
import { asRule, chart, initialState, legend, narration, setRule, stepLabel, tally, trace, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.dv");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const state: State = initialState({ preset: figure.dataset.preset, rule: figure.dataset.rule });

  const draw = () => {
    const last = state.run.states.length - 1;
    part("chart").innerHTML = chart(state);
    part("trace").innerHTML = trace(state);
    part("tally").innerHTML = tally(state);
    part("narration").innerHTML = narration(state);
    part("legend").innerHTML = legend(state);
    output("step").value = stepLabel(state);
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === last;
    for (const id of ["none", "split", "poison"]) {
      button(`rule-${id}`).setAttribute("aria-pressed", String(state.rule === id));
    }
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const last = state.run.states.length - 1;
    if (b.name === "first") state.step = 0;
    else if (b.name === "prev") state.step = Math.max(0, state.step - 1);
    else if (b.name === "next") state.step = Math.min(last, state.step + 1);
    else if (b.name === "last") state.step = last;
    else if (b.name.startsWith("rule-")) setRule(state, asRule(b.name.slice(5)));
    else return;
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
