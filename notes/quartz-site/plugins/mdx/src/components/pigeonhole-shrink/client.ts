// Browser side of the pigeonhole shrink figure: the reader lifts a ball and
// drops it in another bin, or picks which ball an "empty" level sets aside,
// and the proof's recursion reruns on the new placement.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { clampBins, move, shrink } from "./model";
import { binsMarkup, initialState, resultText, statusText, traceMarkup, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pigeonhole-shrink");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="n"]')!;
  let state: State = initialState(clampBins(select.value || figure.dataset.bins));

  const draw = () => {
    const active = document.activeElement;
    const key = active && figure.contains(active) ? active.closest("[data-key]")?.getAttribute("data-key") : null;
    const trace = shrink(state.placement, state.choices);
    part("bins").innerHTML = binsMarkup(state, trace, false);
    part("trace").innerHTML = traceMarkup(state, trace, false);
    part("result").textContent = resultText(state, trace);
    part("status").textContent = statusText(state);
    part("balls").textContent = `n + 1 = ${state.placement.length + 1} balls`;
    if (key) {
      let el = figure.querySelector<HTMLElement>(`[data-key="${key}"]`);
      // A ball that moved away: keep focus in its bin.
      if (!el && key.startsWith("ball-")) el = figure.querySelector<HTMLElement>(`[data-key="bin-${key.split("-")[1]}"]`);
      el?.focus();
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: MouseEvent) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-act]");
    if (!el || !figure.contains(el)) return;
    const bin = Number(el.dataset.bin);
    const act = el.dataset.act;
    if (act === "aside") {
      const depth = Number(el.dataset.depth);
      state.choices = [...state.choices.slice(0, depth), bin];
    } else if (state.lifted === null) {
      if (act === "ball") state.lifted = bin;
      else return;
    } else if (state.lifted === bin) {
      state.lifted = null;
    } else {
      state.placement = move(state.placement, state.lifted, bin);
      state.lifted = null;
      state.choices = [];
      // Focus follows the dropped ball.
      if (act === "ball" || act === "bin") el.setAttribute("data-key", `bin-${bin}`);
    }
    schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && state.lifted !== null) {
      state.lifted = null;
      schedule();
    }
  };

  const onChange = () => {
    state = initialState(clampBins(select.value));
    schedule();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  select.addEventListener("change", onChange);
  enableControls(figure);
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    select.removeEventListener("change", onChange);
    cancel();
  };
}
