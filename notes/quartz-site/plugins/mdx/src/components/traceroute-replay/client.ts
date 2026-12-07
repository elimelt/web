// Browser side of the traceroute replay: step through the probes and switch
// between UDP and ICMP Echo probes.

import { enableControls, lookup } from "../../shared/dom";
import { decodePanel, diagram, inferPanel, initialState, narration, setMode, stepLabel, type State } from "./render";
import type { Preset } from "./model";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.trr");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const state: State = initialState({ preset: figure.dataset.preset });
  const hasModes = state.preset !== "pmtud";

  const draw = () => {
    const last = state.run.steps.length - 1;
    part("diagram").innerHTML = diagram(state);
    part("narration").textContent = narration(state);
    part("decode").innerHTML = decodePanel(state);
    part("infer").innerHTML = inferPanel(state);
    output("step").value = stepLabel(state);
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === last;
    if (hasModes) for (const m of ["udp", "icmp"]) button(`mode-${m}`).setAttribute("aria-pressed", String(state.mode === m));
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const last = state.run.steps.length - 1;
    if (b.name === "first") state.step = 0;
    else if (b.name === "prev") state.step = Math.max(0, state.step - 1);
    else if (b.name === "next") state.step = Math.min(last, state.step + 1);
    else if (b.name === "last") state.step = last;
    else if (b.name.startsWith("mode-")) setMode(state, b.name.slice(5) as Preset);
    else return;
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
