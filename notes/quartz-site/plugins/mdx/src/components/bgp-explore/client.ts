// Browser side of the BGP path-exploration figure: step through the events,
// switch between the full mesh and the hierarchy, between withdrawal and
// announcement and between MRAI 0 and 30 s, draw new message delays, and pick
// the AS whose decision process the table shows.

import { enableControls, lookup } from "../../shared/dom";
import { asEvent, asMrai, chart, choosePreset, configure, focusOptions, initialState, narration, stepLabel, table, tally, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.bgpx");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="focus"]');
  if (!select) return () => {};
  const state: State = initialState({ preset: figure.dataset.preset, event: figure.dataset.event, mrai: figure.dataset.mrai });
  // a restored form state after reload or Back: read the select before drawing
  const restored = Number(select.value);
  if (state.preset.topo.nodes.includes(restored)) state.focus = restored;

  const draw = () => {
    const last = state.run.steps.length - 1;
    part("chart").innerHTML = chart(state);
    part("tally").innerHTML = tally(state);
    part("narration").innerHTML = narration(state);
    part("table").innerHTML = table(state);
    output("step").value = stepLabel(state);
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === last;
    button("pre-clique").setAttribute("aria-pressed", String(state.preset.id === "clique"));
    button("pre-gao").setAttribute("aria-pressed", String(state.preset.id === "gao"));
    button("ev-withdraw").setAttribute("aria-pressed", String(state.event === "withdraw"));
    button("ev-announce").setAttribute("aria-pressed", String(state.event === "announce"));
    button("mrai-0").setAttribute("aria-pressed", String(state.mrai === 0));
    button("mrai-30").setAttribute("aria-pressed", String(state.mrai === 30));
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const last = state.run.steps.length - 1;
    if (b.name === "first") state.step = 0;
    else if (b.name === "prev") state.step = Math.max(0, state.step - 1);
    else if (b.name === "next") state.step = Math.min(last, state.step + 1);
    else if (b.name === "last") state.step = last;
    else if (b.name.startsWith("pre-")) {
      if (b.name.slice(4) === state.preset.id) return;
      choosePreset(state, b.name.slice(4));
      select.innerHTML = focusOptions(state);
      select.value = String(state.focus);
    } else if (b.name.startsWith("ev-")) {
      configure(state, asEvent(b.name.slice(3)), state.mrai);
      state.step = 0;
    } else if (b.name.startsWith("mrai-")) {
      configure(state, state.event, asMrai(b.name.slice(5)));
      state.step = 0;
    } else if (b.name === "reseed") {
      configure(state, state.event, state.mrai, (state.seed % 1000) + 1);
      state.step = 0;
    } else return;
    draw();
  };
  const onChange = () => {
    state.focus = Number(select.value);
    draw();
  };

  figure.addEventListener("click", onClick);
  select.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onChange);
  };
}
