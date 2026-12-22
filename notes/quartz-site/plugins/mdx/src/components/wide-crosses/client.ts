// Browser side of the Wide & Deep crosses figure: clicking a pair in the wide
// tower adds or removes its cross, and the wide-only and joint models retrain
// (the deep-only model has no crosses, so it is trained once).

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { SEEN_CELLS, type Kind } from "./model";
import { embeddings, grid, initialState, losses, readout, results, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.wide-crosses");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const s: State = initialState();
  let stale = false;

  const draw = () => {
    if (stale) {
      s.results = results(s.data, s.crosses, s.results.deep);
      stale = false;
    }
    const focused = (document.activeElement as Element | null)?.closest?.("[data-cell],button[name=show]");
    const key = focused ? (focused.hasAttribute("data-cell") ? `[data-cell="${focused.getAttribute("data-cell")}"]` : `button[name=show][value="${(focused as HTMLButtonElement).value}"]`) : null;
    part("grid").innerHTML = grid(s);
    part("losses").innerHTML = losses(s);
    part("emb").innerHTML = embeddings(s);
    part("readout").innerHTML = readout(s);
    enableControls(figure);
    if (key) figure.querySelector<HTMLElement>(key)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.cell !== undefined) {
      const c = Number(b.dataset.cell);
      if (s.crosses.has(c)) s.crosses.delete(c);
      else s.crosses.add(c);
      s.focus = c;
      stale = true;
    } else if (b.name === "show") s.show = b.value as Kind;
    else if (b.name === "all") {
      s.crosses = new Set(SEEN_CELLS);
      stale = true;
    } else if (b.name === "clear") {
      s.crosses = new Set();
      stale = true;
    } else return;
    schedule();
  };
  const onOver = (event: Event) => {
    const c = (event.target as Element).closest?.("[data-cell]");
    if (!c) return;
    const n = Number(c.getAttribute("data-cell"));
    if (n === s.focus) return;
    s.focus = n;
    part("readout").innerHTML = readout(s);
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("mouseover", onOver);
  figure.addEventListener("focusin", onOver);
  enableControls(figure);
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("mouseover", onOver);
    figure.removeEventListener("focusin", onOver);
    cancel();
  };
}
