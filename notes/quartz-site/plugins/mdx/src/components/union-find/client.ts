// Browser side of the union-find stepper: step through the edge stream,
// switch the linking and find rules (the run is recomputed and the current
// step kept), and replay the stream in a shuffled or the sorted order.

import { enableControls, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { findKey, linkKey, natural, run, shuffled } from "./model";
import { forestSvg, graphSvg, initialState, narration, stepLabel, streamHtml, tally, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.uf");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const linkSel = figure.querySelector<HTMLSelectElement>('select[name="link"]');
  const findSel = figure.querySelector<HTMLSelectElement>('select[name="find"]');
  if (!linkSel || !findSel) return () => {};
  const state: State = initialState(linkKey(figure.dataset.link), findKey(figure.dataset.find));

  const draw = () => {
    const total = state.run.steps.length;
    part("graph").innerHTML = graphSvg(state);
    part("stream").innerHTML = streamHtml(state);
    part("forest").innerHTML = forestSvg(state);
    part("narration").innerHTML = narration(state);
    part("tally").innerHTML = tally(state);
    output("step").value = stepLabel(state);
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === total;
    button("sorted").disabled = state.seed === 0;
  };

  const rerun = (order: number[]) => {
    state.run = run(state.run.graph, order, linkKey(linkSel.value), findKey(findSel.value));
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const total = state.run.steps.length;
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
      case "shuffle":
        state.seed += 1;
        rerun(shuffled(state.run.graph.edges.length, mulberry32(state.seed * 7919 + 11)));
        state.step = total;
        break;
      case "sorted":
        state.seed = 0;
        rerun(natural(state.run.graph));
        state.step = total;
        break;
      default:
        return;
    }
    draw();
  };

  const onChange = () => {
    rerun(state.run.order);
    draw();
  };

  figure.addEventListener("click", onClick);
  linkSel.addEventListener("change", onChange);
  findSel.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    linkSel.removeEventListener("change", onChange);
    findSel.removeEventListener("change", onChange);
  };
}
