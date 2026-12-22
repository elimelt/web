// Browser side of the bipartite-check figure's colour preset: the reader
// selects two vertices to add or remove the edge between them, and the
// two-coloring is rerun on the edited graph. The matching preset is static.

import { enableControls, lookup } from "../../shared/dom";
import { colour, COLOUR_GRAPH } from "./model";
import { colourSvg, colourVerdict, initialColour, isOriginal, toggleEdge, type ColourState } from "./render";

const HINT = "Select two vertices to add or remove the edge between them.";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>('figure.bpc[data-preset="colour"]');
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const state: ColourState = initialColour();
  const reset = button("reset");

  const draw = (hint: string, focus = -1) => {
    part("graph").innerHTML = colourSvg(state, true);
    part("hint").textContent = hint;
    part("verdict").textContent = colourVerdict(colour(state.graph));
    reset.disabled = isOriginal(state.graph);
    if (focus >= 0) part("graph").querySelector<SVGGElement>(`.bpc-node[data-v="${focus}"]`)?.focus();
  };

  const name = (v: number) => state.graph.names[v];
  const choose = (v: number) => {
    if (state.selected < 0) {
      state.selected = v;
      draw(`${name(v)} selected. Select a second vertex, or ${name(v)} again to cancel.`, v);
    } else if (state.selected === v) {
      state.selected = -1;
      draw(HINT, v);
    } else {
      const u = state.selected;
      const t = toggleEdge(state.graph, u, v);
      state.graph = t.graph;
      state.selected = -1;
      draw(`${t.added ? "Added" : "Removed"} edge ${name(Math.min(u, v))} – ${name(Math.max(u, v))}. ${HINT}`, v);
    }
  };

  const vertexOf = (e: Event) => {
    const g = (e.target as Element).closest<SVGGElement>(".bpc-node[data-v]");
    return g && part("graph").contains(g) ? Number(g.dataset.v) : -1;
  };
  const onClick = (e: MouseEvent) => {
    const v = vertexOf(e);
    if (v >= 0) return choose(v);
    if ((e.target as Element).closest("button") === reset && !reset.disabled) {
      state.graph = COLOUR_GRAPH;
      state.selected = -1;
      draw(`Original graph restored. ${HINT}`);
    }
  };
  const onKey = (e: KeyboardEvent) => {
    const v = vertexOf(e);
    if (v >= 0 && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      choose(v);
    } else if (e.key === "Escape" && state.selected >= 0) {
      const was = state.selected;
      state.selected = -1;
      draw(HINT, was);
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw(HINT);
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
  };
}
