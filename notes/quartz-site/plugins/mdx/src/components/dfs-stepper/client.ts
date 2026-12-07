// Browser side of the depth-first search stepper: step through the search,
// toggle the cycle closed by the latest back edge, and draw random graphs.

import { enableControls, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { presetKey, PRESETS, randomGraph, run, snapshot } from "./model";
import { graphSvg, initialState, narration, parens, stackHtml, stepLabel, tally, timelineSvg, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.dfs");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const preset = presetKey(figure.dataset.preset);
  const state: State = initialState(preset);

  const draw = () => {
    const total = state.run.events.length;
    const s = snapshot(state.run, state.step);
    part("graph").innerHTML = graphSvg(state);
    part("stack").innerHTML = stackHtml(state);
    part("narration").innerHTML = narration(state);
    part("tally").innerHTML = tally(state);
    part("timeline").innerHTML = timelineSvg(state);
    part("parens").innerHTML = parens(state);
    output("step").value = stepLabel(state);
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === total;
    const cycle = button("cycle");
    cycle.disabled = s.lastBack < 0;
    cycle.setAttribute("aria-pressed", String(state.showCycle && s.lastBack >= 0));
    button("preset").disabled = state.seed === 0;
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const total = state.run.events.length;
    switch (b.name) {
      case "first":
        state.step = 0;
        break;
      case "prev":
        state.step = Math.max(0, state.step - 1);
        break;
      case "next":
        state.step = Math.min(total, state.step + 1);
        break;
      case "last":
        state.step = total;
        break;
      case "cycle":
        state.showCycle = !state.showCycle;
        break;
      case "random": {
        const g = PRESETS[preset];
        state.seed += 1;
        state.run = run(randomGraph(mulberry32(state.seed * 7919 + (g.directed ? 1 : 2)), g.directed, g.names.length));
        state.step = 0;
        break;
      }
      case "preset":
        state.seed = 0;
        state.run = run(PRESETS[preset]);
        state.step = state.run.events.length;
        break;
      default:
        return;
    }
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
