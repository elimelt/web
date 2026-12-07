// Browser side of the GCN propagation figure: pick a test node and how many
// of the two layers propagate, and redraw from the same forward pass.

import { enableControls, lookup } from "../../shared/dom";
import { view } from "./model";
import { barsHtml, graphSvg, headHtml, hopCount, storyHtml, tableHtml, targetIndex } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.gp");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const state = { t: targetIndex(figure.dataset.target), hops: hopCount(figure.dataset.hops) };

  const draw = () => {
    const vw = view(state.t, state.hops);
    part("graph").innerHTML = graphSvg(vw);
    part("head").innerHTML = headHtml(vw);
    part("bars").innerHTML = barsHtml(vw);
    part("table").innerHTML = tableHtml(vw);
    part("story").innerHTML = storyHtml(state.t, state.hops);
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name]")) {
      const current = b.name === "target" ? state.t : state.hops;
      b.setAttribute("aria-pressed", String(Number(b.value) === current));
    }
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button[name]");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name === "target") state.t = targetIndex(b.value);
    else if (b.name === "hops") state.hops = hopCount(b.value);
    else return;
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  return () => figure.removeEventListener("click", onClick);
}
