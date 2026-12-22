// Browser side of the pipeline replay figure: switches the schedule shown and
// between the recorded step and the equal-cost replay.

import { enableControls, lookup } from "../../shared/dom";
import { chartHtml, controlsHtml, headHtml, statsHtml, type State, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pr");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const st: State = { id: figure.dataset.schedule ?? "1f1b", view: (figure.dataset.view as View) ?? "recorded" };
  const draw = () => {
    part("controls").innerHTML = controlsHtml(st, true);
    part("head").innerHTML = headHtml(st);
    part("chart").innerHTML = chartHtml(st);
    part("stats").innerHTML = statsHtml(st);
  };
  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name.startsWith("s-")) st.id = b.name.slice(2);
    else if (b.name === "view-recorded") st.view = "recorded";
    else if (b.name === "view-sim") st.view = "sim";
    else return;
    draw();
    figure.querySelector<HTMLButtonElement>(`button[name="${b.name}"]`)?.focus();
  };
  figure.addEventListener("click", onClick);
  enableControls(figure);
  return () => figure.removeEventListener("click", onClick);
}
