// Browser side of the blocking/nonblocking ordering figure. The code block is
// the control: a line's handle drags it (or moves it with the arrow keys) and
// its operator button toggles = and <=. Everything below is recomputed.

import { enableControls, frameScheduler } from "../../shared/dom";
import type { Config } from "./model";
import { circuit, code, initial, summary, waves } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.nba");
  if (!figure) return () => {};
  let cfg: Config = initial({ order: figure.dataset.order, ops: figure.dataset.ops });
  const part = (n: string) => figure.querySelector<HTMLElement>(`[data-part="${n}"]`)!;
  let focus: { name: string; id: string } | null = null;
  let dragging: { id: number; pointer: number } | null = null;

  const draw = () => {
    part("code").innerHTML = code(cfg, true);
    part("circuit").innerHTML = circuit(cfg);
    part("summary").innerHTML = summary(cfg);
    part("waves").innerHTML = waves(cfg);
    if (dragging) part("code").querySelector(`.nba-line[data-id="${dragging.id}"]`)?.classList.add("nba-drag");
    if (focus) part("code").querySelector<HTMLButtonElement>(`button[name="${focus.name}"][value="${focus.id}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const move = (id: number, to: number) => {
    const order = cfg.order.filter((x) => x !== id);
    order.splice(Math.max(0, Math.min(2, to)), 0, id);
    if (order.join("") !== cfg.order.join("")) {
      cfg = { ...cfg, order };
      schedule();
    }
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="op"]');
    if (!b) return;
    const id = Number(b.value);
    const ops = [...cfg.ops];
    ops[id] = ops[id] === "=" ? "<=" : "=";
    cfg = { ...cfg, ops };
    focus = { name: "op", id: b.value };
    schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest<HTMLButtonElement>('button[name="move"]');
    if (!g || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    const id = Number(g.value);
    focus = { name: "move", id: g.value };
    move(id, cfg.order.indexOf(id) + (event.key === "ArrowUp" ? -1 : 1));
  };

  /** The slot the pointer is over, from the midpoints of the lines as laid out now. */
  const slotAt = (y: number): number => {
    const lines = [...part("code").querySelectorAll<HTMLElement>(".nba-line")];
    let slot = 0;
    lines.forEach((li, i) => {
      const r = li.getBoundingClientRect();
      if (y > r.top + r.height / 2) slot = i;
    });
    return slot;
  };

  const onDown = (event: PointerEvent) => {
    const g = (event.target as Element).closest<HTMLButtonElement>('button[name="move"]');
    if (!g || event.button !== 0) return;
    event.preventDefault();
    dragging = { id: Number(g.value), pointer: event.pointerId };
    focus = { name: "move", id: g.value };
    g.focus();
    figure.classList.add("nba-dragging");
    draw();
  };
  const onMove = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== dragging.pointer) return;
    move(dragging.id, slotAt(event.clientY));
  };
  const onUp = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== dragging.pointer) return;
    dragging = null;
    figure.classList.remove("nba-dragging");
    schedule();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  figure.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    figure.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  };
}
