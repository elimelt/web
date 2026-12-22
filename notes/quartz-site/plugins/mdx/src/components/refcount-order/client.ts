// Browser side of the refcount ordering figure: reorders, toggles and drags
// rows, replays the events through the model and redraws.

import { enableControls, lookup } from "../../shared/dom";
import { moveTo, replay, type EventId } from "./model";
import { initialState, outcome, rows, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.refcount-order");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const list = part("rows");
  const out = part("outcome");
  let state: State = initialState();

  const draw = (focus?: { id: string; name: string }) => {
    const run = replay(state.order, state.off, state.permanent);
    list.innerHTML = rows(state, run);
    out.innerHTML = outcome(run);
    enableControls(list);
    for (const b of list.querySelectorAll<HTMLButtonElement>("button[data-edge]")) b.disabled = true;
    if (focus) {
      const sel = focus.name === "permanent" ? 'input[name="permanent"]' : `[name="${focus.name}"][value="${focus.id}"]`;
      let el = list.querySelector<HTMLElement>(sel);
      if (el && (el as HTMLButtonElement).disabled) el = list.querySelector<HTMLElement>(`[name="grip"][value="${focus.id}"]`);
      el?.focus();
    }
  };

  const move = (id: EventId, by: number, name: string) => {
    const i = state.order.indexOf(id);
    const j = i + by;
    if (j < 0 || j >= state.order.length) return;
    state = { ...state, order: moveTo(state.order, i, j) };
    draw({ id, name });
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.name === "up") move(b.value as EventId, -1, "up");
    else if (b.name === "down") move(b.value as EventId, 1, "down");
    else if (b.name === "reset") {
      state = initialState();
      draw();
    }
  };

  const onChange = (event: Event) => {
    const input = event.target as HTMLInputElement;
    if (input.name === "on") {
      const off = new Set(state.off);
      if (input.checked) off.delete(input.value as EventId);
      else off.add(input.value as EventId);
      state = { ...state, off };
      draw({ id: input.value, name: "on" });
    } else if (input.name === "permanent") {
      state = { ...state, permanent: input.checked };
      draw({ id: "create", name: "permanent" });
    }
  };

  const onKey = (event: KeyboardEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="grip"]');
    if (!b) return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      move(b.value as EventId, event.key === "ArrowUp" ? -1 : 1, "grip");
    }
  };

  // Dragging by the grip: the row follows the pointer to the slot whose
  // midpoint it has passed.
  let drag: { id: EventId; pointer: number } | null = null;
  const onDown = (event: PointerEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="grip"]');
    if (!b || b.disabled || event.button !== 0) return;
    drag = { id: b.value as EventId, pointer: event.pointerId };
    list.setPointerCapture(event.pointerId);
    figure.dataset.dragging = b.value;
    event.preventDefault();
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const items = [...list.querySelectorAll<HTMLElement>(".rco-row")];
    let j = 0;
    for (const item of items) {
      if (item.dataset.id === drag.id) continue;
      const r = item.getBoundingClientRect();
      if (event.clientY > r.top + r.height / 2) j++;
    }
    const i = state.order.indexOf(drag.id);
    if (i !== j) {
      state = { ...state, order: moveTo(state.order, i, j) };
      draw();
      list.querySelector(`.rco-row[data-id="${drag.id}"]`)?.classList.add("rco-held");
    }
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const id = drag.id;
    drag = null;
    delete figure.dataset.dragging;
    if (list.hasPointerCapture(event.pointerId)) list.releasePointerCapture(event.pointerId);
    draw({ id, name: "grip" });
  };

  figure.addEventListener("click", onClick);
  list.addEventListener("change", onChange);
  list.addEventListener("keydown", onKey);
  list.addEventListener("pointerdown", onDown);
  list.addEventListener("pointermove", onMove);
  list.addEventListener("pointerup", onUp);
  list.addEventListener("pointercancel", onUp);
  enableControls(figure);
  figure.dataset.live = "true";
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    list.removeEventListener("change", onChange);
    list.removeEventListener("keydown", onKey);
    list.removeEventListener("pointerdown", onDown);
    list.removeEventListener("pointermove", onMove);
    list.removeEventListener("pointerup", onUp);
    list.removeEventListener("pointercancel", onUp);
  };
}
