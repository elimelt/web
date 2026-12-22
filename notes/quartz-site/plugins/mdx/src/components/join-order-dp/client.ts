// Browser side of the join-order figure: the reader joins tiles pairwise,
// splits joins, or builds the DP's plan for a set from the table.

import { enableControls, frameScheduler } from "../../shared/dom";
import { isLeaf, join, KEYS, leaf } from "./model";
import { initialState, lattice, readout, svg, withPlan, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.join-order-dp");
  if (!figure) return () => {};
  const canvas = figure.querySelector<HTMLElement>('[data-part="canvas"]')!;
  const out = figure.querySelector<HTMLElement>('[data-part="readout"]')!;
  const table = figure.querySelector<HTMLElement>('[data-part="lattice"]')!;
  let state: State = initialState();
  let focus: string | null = null;

  const draw = () => {
    canvas.innerHTML = svg(state);
    out.innerHTML = readout(state);
    table.innerHTML = lattice(state);
    enableControls(table);
    if (focus) canvas.querySelector<SVGGElement>(focus)?.focus();
    focus = null;
  };
  const frame = frameScheduler(draw);

  const pick = (i: number) => {
    if (state.selected === null) state.selected = i;
    else if (state.selected === i) state.selected = null;
    else {
      const a = Math.min(state.selected, i);
      const b = Math.max(state.selected, i);
      const forest = state.forest.slice();
      forest[a] = join(state.forest[state.selected], state.forest[i]);
      forest.splice(b, 1);
      state = { ...state, forest, selected: null };
      focus = `[data-root="${a}"]`;
      return frame.schedule();
    }
    focus = `[data-root="${i}"]`;
    frame.schedule();
  };

  const split = (i: number) => {
    const t = state.forest[i];
    if (isLeaf(t)) return;
    const forest = state.forest.slice();
    forest.splice(i, 1, t.left, t.right);
    state = { ...state, forest, selected: null };
    focus = `[data-root="${i}"]`;
    frame.schedule();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const s = target.closest("[data-split]");
    if (s) return split(Number(s.getAttribute("data-split")));
    const r = target.closest("[data-root]");
    if (r) return pick(Number(r.getAttribute("data-root")));
    const button = target.closest("button");
    if (!button || button.disabled) return;
    if (button.name === "clear") {
      state = { forest: KEYS.map((_, i) => leaf(i)), selected: null, status: "" };
    } else if (button.name === "chip") {
      state = { ...state, forest: withPlan(state.forest, Number(button.value)), selected: null };
    }
    frame.schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const s = target.closest("[data-split]");
    const r = target.closest("[data-root]");
    if (event.key === "Enter" || event.key === " ") {
      if (s) {
        event.preventDefault();
        split(Number(s.getAttribute("data-split")));
      } else if (r) {
        event.preventDefault();
        pick(Number(r.getAttribute("data-root")));
      }
    } else if ((event.key === "Delete" || event.key === "Backspace") && r) {
      event.preventDefault();
      split(Number(r.getAttribute("data-root")));
    } else if (event.key === "Escape" && state.selected !== null) {
      state = { ...state, selected: null };
      frame.schedule();
    }
  };

  figure.addEventListener("click", onClick);
  canvas.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    canvas.removeEventListener("keydown", onKey);
    frame.cancel();
  };
}
