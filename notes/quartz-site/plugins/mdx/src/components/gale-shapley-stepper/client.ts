// Browser side of the Gale-Shapley stepper: step through the proposals, swap
// the proposing side, move a name up a preference list, or draw random lists.

import { enableControls, lookup } from "../../shared/dom";
import { preset, promote, randomPrefs } from "./model";
import { board, initialState, narration, recompute, stableTable, stepLabel, tally, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.gs");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const state: State = initialState({ preset: figure.dataset.preset });
  let seed = 0;

  const draw = (focus?: { who: string; a: number; k: number }) => {
    const total = state.run.steps.length;
    part("board").innerHTML = board(state);
    part("tally").innerHTML = tally(state);
    part("narration").innerHTML = narration(state);
    part("stable").innerHTML = stableTable(state);
    output("step").value = stepLabel(state);
    for (const chip of part("board").querySelectorAll<HTMLButtonElement>("button.gs-chip")) chip.disabled = false;
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === total;
    button("side-C").setAttribute("aria-pressed", String(state.side === "C"));
    button("side-S").setAttribute("aria-pressed", String(state.side === "S"));
    if (focus) {
      const k = Math.max(0, focus.k);
      part("board").querySelector<HTMLButtonElement>(`button.gs-chip[data-who="${focus.who}"][data-a="${focus.a}"][data-k="${k}"]`)?.focus();
    }
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const total = state.run.steps.length;
    if (b.classList.contains("gs-chip")) {
      const who = b.dataset.who as "C" | "S";
      const a = Number(b.dataset.a);
      const k = Number(b.dataset.k);
      if (k === 0) return;
      const lists = who === "C" ? state.prefs.comp : state.prefs.stud;
      lists[a] = promote(lists[a], k);
      recompute(state);
      draw({ who, a, k: k - 1 });
      return;
    }
    if (b.name === "first") state.step = 0;
    else if (b.name === "prev") state.step = Math.max(0, state.step - 1);
    else if (b.name === "next") state.step = Math.min(total, state.step + 1);
    else if (b.name === "last") state.step = total;
    else if (b.name === "side-C" || b.name === "side-S") {
      state.side = b.name === "side-C" ? "C" : "S";
      recompute(state);
    } else if (b.name === "shuffle") {
      seed += 1;
      state.prefs = randomPrefs(state.prefs.comp.length, seed * 7919 + state.prefs.comp.length);
      recompute(state);
    } else if (b.name === "reset") {
      const p = preset(state.presetId);
      state.prefs = p.prefs;
      state.side = p.side;
      recompute(state);
    } else return;
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
