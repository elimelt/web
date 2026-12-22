// Browser side of the stream laziness trace: the arrows, ×, Add buttons and
// terminal menu edit the pipeline, and the whole grid is recomputed by the
// model and redrawn, with focus returned to the matching control.

import { enableControls, lookup } from "../../shared/dom";
import { addOp, moveOp, removeOp, type Op, type Terminal } from "./model";
import { grid, initialState, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.stream-laziness-trace");
  if (!figure) return () => {};
  const body = lookup(figure).part("body");
  let state: State = initialState();

  const draw = (focus?: string) => {
    body.innerHTML = grid(state, false);
    if (focus) {
      const target = body.querySelector<HTMLElement>(focus);
      if (target && !(target as HTMLButtonElement).disabled) target.focus();
      else body.querySelector<HTMLElement>('select[name="terminal"]')?.focus();
    }
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || b.disabled || !body.contains(b)) return;
    const i = Number(b.value);
    if (b.name === "up") {
      state = { ...state, ops: moveOp(state.ops, i, -1) };
      draw(`button[name="up"][value="${i - 1}"]`);
    } else if (b.name === "down") {
      state = { ...state, ops: moveOp(state.ops, i, 1) };
      draw(`button[name="down"][value="${i + 1}"]`);
    } else if (b.name === "remove") {
      state = { ...state, ops: removeOp(state.ops, i) };
      draw(`button[name="remove"][value="${Math.min(i, state.ops.length - 1)}"]`);
    } else if (b.name === "add") {
      state = { ...state, ops: addOp(state.ops, b.value as Op) };
      draw(`button[name="add"][value="${b.value}"]`);
    }
  };

  const onChange = (event: Event) => {
    const sel = event.target as HTMLSelectElement;
    if (sel.name !== "terminal") return;
    state = { ...state, terminal: sel.value as Terminal };
    draw('select[name="terminal"]');
  };

  body.addEventListener("click", onClick);
  body.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  return () => {
    body.removeEventListener("click", onClick);
    body.removeEventListener("change", onChange);
  };
}
