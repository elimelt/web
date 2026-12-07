// Browser side of the bipartite-check figure: step through the run, toggle the
// preset's odd chord, and draw random graphs.

import { enableControls, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { colour, COLOUR_GRAPH, hopcroftKarp, MATCH_GRAPH, randomBGraph, randomColourGraph } from "./model";
import { graphSvg, initialState, narration, statusHtml, stepLabel, total, withoutChord, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.bpc");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const state: State = initialState(figure.dataset.preset);
  const isColour = state.preset === "colour";
  const chord = isColour ? button("chord") : null;

  const draw = () => {
    const n = total(state);
    part("graph").innerHTML = graphSvg(state);
    part("status").innerHTML = statusHtml(state);
    part("narration").innerHTML = narration(state);
    output("step").value = stepLabel(state);
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === n;
    button("preset").disabled = state.seed === 0;
    if (chord) {
      chord.disabled = state.seed !== 0;
      chord.setAttribute("aria-pressed", String(state.chord));
    }
  };

  const reload = (atEnd: boolean) => {
    if (isColour) state.colourRun = colour(state.graph);
    else state.matchRun = hopcroftKarp(state.bgraph);
    state.step = atEnd ? total(state) : 0;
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
      case "chord":
        state.chord = !state.chord;
        state.graph = state.chord ? COLOUR_GRAPH : withoutChord(COLOUR_GRAPH);
        reload(true);
        break;
      case "random": {
        state.seed += 1;
        const rand = mulberry32(state.seed * 7919 + (isColour ? 1 : 2));
        if (isColour) state.graph = randomColourGraph(rand, rand() < 0.5);
        else state.bgraph = randomBGraph(rand, 7, 7);
        reload(false);
        break;
      }
      case "preset":
        state.seed = 0;
        state.chord = true;
        state.graph = COLOUR_GRAPH;
        state.bgraph = MATCH_GRAPH;
        reload(false);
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
