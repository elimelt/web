// Browser side of the fate-sharing graph: pressing a node fails or repairs
// it, and the diagram, both connection rows and the survival table are
// redrawn from the model.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { shortestPath, status } from "./model";
import { initialState, plots, rows, table } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.fate-sharing-graph");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const state = initialState();
  const plot = part("plot");
  const reopen = button("reopen");
  const repair = button("repair");
  let lastTable = "";

  const draw = () => {
    const active = (document.activeElement as Element | null)?.closest?.(".fate-sharing-graph-node");
    const focused = active?.getAttribute("data-id");
    const layout = active?.closest("svg")?.getAttribute("data-layout");
    const s = status(state.circuit, state.failed);
    plot.innerHTML = plots(state, s);
    const r = rows(state, s);
    part("dg").innerHTML = r.dg;
    part("vc").innerHTML = r.vc;
    const t = table(state);
    if (t !== lastTable) {
      part("table").innerHTML = t;
      lastTable = t;
    }
    const fresh = shortestPath(state.failed);
    reopen.disabled = s.circuit.alive || fresh === null;
    repair.disabled = state.failed.size === 0;
    if (focused) plot.querySelector<SVGGElement>(`svg[data-layout="${layout}"] .fate-sharing-graph-node[data-id="${focused}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const toggle = (id: string) => {
    if (state.failed.has(id)) state.failed.delete(id);
    else state.failed.add(id);
    schedule();
  };
  const onClick = (event: MouseEvent) => {
    const node = (event.target as Element).closest(".fate-sharing-graph-node");
    if (node) toggle(node.getAttribute("data-id")!);
  };
  const onKey = (event: KeyboardEvent) => {
    const node = (event.target as Element).closest(".fate-sharing-graph-node");
    if (node && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      toggle(node.getAttribute("data-id")!);
    }
  };
  const onReopen = () => {
    const path = shortestPath(state.failed);
    if (path) state.circuit = path;
    schedule();
  };
  const onRepair = () => {
    state.failed.clear();
    schedule();
  };

  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  reopen.addEventListener("click", onReopen);
  repair.addEventListener("click", onRepair);
  enableControls(figure);
  lastTable = part("table").innerHTML;
  draw();
  return () => {
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    reopen.removeEventListener("click", onReopen);
    repair.removeEventListener("click", onRepair);
    cancel();
  };
}
