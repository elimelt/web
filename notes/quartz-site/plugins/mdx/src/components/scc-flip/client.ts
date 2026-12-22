// Browser side of the SCC flip figure: clicking an edge (or pressing Enter on
// it) reverses it, and Tarjan's algorithm reruns on the edited graph.

import { change, flip, tarjan } from "./model";
import { colours, condensationSvg, graphSvg, initialState, noteFor, summary, vertexColours, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.scc-flip");
  if (!figure) return () => {};
  const state: State = initialState();
  const graph = figure.querySelector<SVGSVGElement>('[data-part="graph"]')!;
  const cond = figure.querySelector<SVGSVGElement>('[data-part="cond"]')!;
  const out = figure.querySelector<HTMLElement>('[data-part="summary"]')!;
  const n = state.graph.names.length;

  const draw = (focus = -1) => {
    const s = tarjan(n, state.graph.edges);
    graph.innerHTML = graphSvg(state, s, true);
    cond.innerHTML = condensationSvg(state, s);
    out.textContent = summary(state, s);
    state.prev = vertexColours(s, colours(s, state.prev));
    if (focus >= 0) graph.querySelector<SVGGElement>(`[data-edge="${focus}"]`)?.focus({ preventScroll: true });
  };

  const reverse = (i: number, keepFocus: boolean) => {
    const was = state.graph.edges[i];
    const before = tarjan(n, state.graph.edges);
    state.graph.edges = flip(state.graph.edges, i);
    const after = tarjan(n, state.graph.edges);
    const { merged, split } = change(before, after);
    state.last = i;
    state.note = noteFor(state.graph, was, before, after, merged, split);
    draw(keepFocus ? i : -1);
  };

  const onClick = (event: MouseEvent) => {
    const edge = (event.target as Element).closest<SVGGElement>("[data-edge]");
    if (edge) reverse(Number(edge.dataset.edge), document.activeElement === edge);
  };
  const onKey = (event: KeyboardEvent) => {
    const edge = (event.target as Element).closest<SVGGElement>("[data-edge]");
    if (edge && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      reverse(Number(edge.dataset.edge), true);
    }
  };

  graph.addEventListener("click", onClick);
  graph.addEventListener("keydown", onKey);
  draw();
  return () => {
    graph.removeEventListener("click", onClick);
    graph.removeEventListener("keydown", onKey);
  };
}
