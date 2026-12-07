// Browser side of the breadth-first search layer stepper: step through the
// search, toggle the odd cycle or the direction of each level, and draw random
// graphs.

import { enableControls, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { presetKey, PRESETS, qSnapshot, randomGraph } from "./model";
import { arraysHtml, graphSvg, initialState, levelTable, narration, queueHtml, stateFor, stepLabel, tally, total, type State, type Strategy } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.bfsl");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const preset = presetKey(figure.dataset.preset);
  let state: State = initialState(preset);
  const level = state.view === "level";

  const draw = () => {
    const n = total(state);
    part("graph").innerHTML = graphSvg(state);
    part("queue").innerHTML = queueHtml(state);
    part("narration").innerHTML = narration(state);
    part("tally").innerHTML = tally(state);
    output("step").value = stepLabel(state);
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === n;
    if (level) {
      part("table").innerHTML = levelTable(state);
      for (const s of ["td", "bu", "rule"]) button(s).setAttribute("aria-pressed", String(state.strategy === s));
    } else {
      part("arrays").innerHTML = arraysHtml(state);
      const s = qSnapshot(state.q, state.step);
      const cycle = button("cycle");
      cycle.disabled = s.lastSame < 0;
      cycle.setAttribute("aria-pressed", String(state.showCycle && s.lastSame >= 0));
      button("preset").disabled = state.seed === 0;
    }
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const n = total(state);
    switch (b.name) {
      case "first":
        state.step = 0;
        break;
      case "prev":
        state.step = Math.max(0, state.step - 1);
        break;
      case "next":
        state.step = Math.min(n, state.step + 1);
        break;
      case "last":
        state.step = n;
        break;
      case "cycle":
        state.showCycle = !state.showCycle;
        break;
      case "td":
      case "bu":
      case "rule":
        state.strategy = b.name as Strategy;
        break;
      case "random": {
        const seed = state.seed + 1;
        const size = PRESETS[preset].graph.names.length;
        state = stateFor(preset, randomGraph(mulberry32(seed * 7919 + size), size), seed);
        state.step = 0;
        break;
      }
      case "preset":
        state = initialState(preset);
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
