// Browser side of the vertex cover figure: choosing a dashed edge matches it
// and puts both ends in the cover; once the matching is maximal, choosing a
// ringed vertex drops it. Each finished cover adds a dot to the histogram.

import { enableControls, lookup } from "../../shared/dom";
import { uncoveredEdges } from "./model";
import { canDrop, chart, cover, histogram, initialState, isMaximal, status, tally, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.vm");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const state: State = { ...initialState({ preset: figure.dataset.preset }), live: true };

  const draw = (keepFocus = false) => {
    part("chart").innerHTML = chart(state);
    part("status").innerHTML = status(state);
    part("tally").innerHTML = tally(state);
    part("hist").innerHTML = histogram(state);
    button("again").disabled = state.matching.length === 0;
    if (keepFocus) {
      // keep the keyboard on the diagram: the first edge or vertex still to choose, else New cover
      const next = figure.querySelector<SVGGElement>("[data-edge], [data-vertex]");
      if (next) next.focus();
      else if (!button("again").disabled) button("again").focus();
    }
  };

  const matchEdge = (e: number) => {
    if (!uncoveredEdges(state.graph, cover(state)).includes(e)) return;
    state.matching.push(e);
    if (isMaximal(state)) state.attempts.push({ size: cover(state).size });
    draw(true);
  };

  const dropVertex = (v: number) => {
    if (!canDrop(state).includes(v)) return;
    state.dropped.push(v);
    if (!canDrop(state).length && state.attempts.length) state.attempts[state.attempts.length - 1].pruned = cover(state).size;
    draw(true);
  };

  const act = (target: Element) => {
    const edge = target.closest<SVGGElement>("[data-edge]");
    if (edge && figure.contains(edge)) return matchEdge(Number(edge.dataset.edge)), true;
    const vertex = target.closest<SVGGElement>("[data-vertex]");
    if (vertex && figure.contains(vertex)) return dropVertex(Number(vertex.dataset.vertex)), true;
    return false;
  };

  const onClick = (event: Event) => {
    const target = event.target as Element;
    if (act(target)) return;
    const b = target.closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b) || b.name !== "again") return;
    state.matching = [];
    state.dropped = [];
    draw();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.target as Element;
    if (target.closest?.("[data-edge], [data-vertex]")) {
      event.preventDefault();
      act(target);
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
  };
}
