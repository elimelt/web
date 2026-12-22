// Browser side of the GCN propagation figure: pick a test node, take nodes of
// its subgraph out of the graph or put them back, and redraw from the same
// forward pass at every hop count.

import { enableControls, lookup } from "../../shared/dom";
import { view } from "./model";
import { graphSvg, headHtml, predHtml, storyHtml, tableHtml, targetIndex } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.gp");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let t = targetIndex(figure.dataset.target);
  let removed = new Set<number>();

  const draw = (focusNode?: number) => {
    const vw = view(t, removed);
    part("graph").innerHTML = graphSvg(vw, true);
    part("head").innerHTML = headHtml(vw);
    part("preds").innerHTML = predHtml(vw);
    part("table").innerHTML = tableHtml(vw);
    part("story").innerHTML = storyHtml(vw);
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="target"]')) b.setAttribute("aria-pressed", String(Number(b.value) === t));
    button("restore").disabled = removed.size === 0;
    if (focusNode !== undefined) part("graph").querySelector<SVGGElement>(`[data-node="${focusNode}"]`)?.focus();
  };

  const toggle = (u: number) => {
    removed = new Set(removed);
    if (removed.has(u)) removed.delete(u);
    else removed.add(u);
    draw(u);
  };

  const onClick = (e: Event) => {
    const node = (e.target as Element).closest<SVGGElement>("[data-node]");
    if (node && figure.contains(node)) return toggle(Number(node.dataset.node));
    const b = (e.target as Element).closest<HTMLButtonElement>("button[name]");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name === "target") {
      t = targetIndex(b.value);
      removed = new Set();
    } else if (b.name === "restore") removed = new Set();
    else return;
    draw();
  };

  const onKey = (e: KeyboardEvent) => {
    const node = (e.target as Element).closest<SVGGElement>("[data-node]");
    if (!node || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    toggle(Number(node.dataset.node));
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
