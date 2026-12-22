// Browser side of the BFS direction chooser: pressing a level's top-down or
// bottom-up button sets that level's direction, shows its checks on the graph
// and updates the totals. The static presets have no script work to do.

import { enableControls, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { presetKey, randomGraph, type Dir } from "./model";
import { focusNote, initialState, ledgerHtml, levelSvg, stateFor, totalsHtml, type State } from "./render";

const RANDOM_N = 20;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.bfsl-chooser");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const preset = presetKey(figure.dataset.preset);
  let state: State = initialState(preset);

  const drawFocus = () => {
    part("graph").innerHTML = levelSvg(state);
    part("note").innerHTML = focusNote(state);
    part("totals").innerHTML = totalsHtml(state);
    for (const row of figure.querySelectorAll<HTMLElement>(".bfsl-row")) row.classList.toggle("bfsl-row-focus", Number(row.dataset.row) === state.focus);
    for (const b of figure.querySelectorAll<HTMLButtonElement>(".bfsl-opt")) {
      b.setAttribute("aria-pressed", String(state.dirs[Number(b.dataset.level)] === b.dataset.dir));
    }
  };

  const drawAll = () => {
    part("ledger").innerHTML = ledgerHtml(state);
    enableControls(part("ledger"));
    button("preset").disabled = state.seed === 0;
    drawFocus();
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.classList.contains("bfsl-opt")) {
      const i = Number(b.dataset.level);
      state.dirs[i] = b.dataset.dir as Dir;
      state.focus = i;
      drawFocus();
      return;
    }
    if (b.name === "random") {
      const seed = state.seed + 1;
      state = stateFor(preset, randomGraph(mulberry32(seed * 7919 + RANDOM_N), RANDOM_N, 0.15), seed);
    } else if (b.name === "preset") {
      state = initialState(preset);
    } else return;
    drawAll();
  };

  // Focusing a level's button shows that level's checks without changing its direction.
  const onFocus = (e: FocusEvent) => {
    const b = (e.target as Element).closest?.<HTMLButtonElement>(".bfsl-opt");
    if (!b) return;
    const i = Number(b.dataset.level);
    if (i !== state.focus) {
      state.focus = i;
      drawFocus();
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("focusin", onFocus);
  enableControls(figure);
  drawAll();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("focusin", onFocus);
  };
}
