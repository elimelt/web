// Browser side of the replicated-set figure: add and remove at a replica,
// send one replica's state to another (by button or by dragging its letter),
// and redraw the cards, the agreement list and the action trail.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { DYNAMO, run, type Action, type Rid } from "./model";
import { cards, trail, verdict } from "./render";

const MAX_ACTIONS = 60;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.set-crdt-merge");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let actions: Action[] = [...DYNAMO];
  let drag: { from: Rid; id: number } | null = null;

  const draw = () => {
    const active = document.activeElement as HTMLElement | null;
    let twin: string | null = null;
    if (active instanceof HTMLButtonElement && part("cards").contains(active)) {
      twin = `button[name="${active.name}"]` + ["at", "e", "from", "to"].map((k) => (active.dataset[k] !== undefined ? `[data-${k}="${active.dataset[k]}"]` : "")).join("");
    }
    const w = run(actions);
    const prev = actions.length ? run(actions.slice(0, -1)) : null;
    part("cards").innerHTML = cards(w, prev, true);
    part("verdict").innerHTML = verdict(w);
    part("trail").innerHTML = trail(actions);
    const t = part("trail");
    t.scrollLeft = t.scrollWidth;
    if (twin) figure.querySelector<HTMLElement>(twin)?.focus({ preventScroll: true });
  };
  const { schedule, cancel } = frameScheduler(draw);

  const act = (a: Action) => {
    if (actions.length >= MAX_ACTIONS) actions = actions.slice(1 - MAX_ACTIONS);
    actions = [...actions, a];
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || !figure.contains(b) || b.disabled) return;
    const d = b.dataset;
    if (b.name === "add" || b.name === "remove") act({ kind: b.name, at: Number(d.at) as Rid, e: d.e! });
    else if (b.name === "send") act({ kind: "merge", from: Number(d.from) as Rid, to: Number(d.to) as Rid });
    else if (b.name === "undo") {
      actions = actions.slice(0, -1);
      schedule();
    } else if (b.name === "clear") {
      actions = [];
      schedule();
    } else if (b.name === "dynamo") {
      actions = [...DYNAMO];
      schedule();
    }
  };

  const cardAt = (x: number, y: number): HTMLElement | null =>
    (document.elementFromPoint(x, y)?.closest(".set-crdt-merge-card") as HTMLElement | null) ?? null;

  const onDown = (event: PointerEvent) => {
    const h = (event.target as Element).closest<HTMLElement>(".set-crdt-merge-handle");
    if (!h || !figure.contains(h)) return;
    event.preventDefault();
    drag = { from: Number(h.dataset.rid) as Rid, id: event.pointerId };
    h.setPointerCapture(event.pointerId);
    figure.classList.add("set-crdt-merge-dragging");
    h.closest(".set-crdt-merge-card")?.classList.add("set-crdt-merge-source");
  };
  const clearMarks = () => {
    for (const c of figure.querySelectorAll(".set-crdt-merge-card")) c.classList.remove("set-crdt-merge-source", "set-crdt-merge-target");
    figure.classList.remove("set-crdt-merge-dragging");
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const over = cardAt(event.clientX, event.clientY);
    for (const c of figure.querySelectorAll<HTMLElement>(".set-crdt-merge-card")) {
      c.classList.toggle("set-crdt-merge-target", c === over && Number(c.dataset.rid) !== drag.from);
    }
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const over = cardAt(event.clientX, event.clientY);
    const from = drag.from;
    drag = null;
    clearMarks();
    if (over && figure.contains(over)) {
      const to = Number(over.dataset.rid) as Rid;
      if (to !== from) act({ kind: "merge", from, to });
    }
  };
  const onCancel = () => {
    drag = null;
    clearMarks();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("pointerdown", onDown);
  figure.addEventListener("pointermove", onMove);
  figure.addEventListener("pointerup", onUp);
  figure.addEventListener("pointercancel", onCancel);
  enableControls(figure);
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("pointerdown", onDown);
    figure.removeEventListener("pointermove", onMove);
    figure.removeEventListener("pointerup", onUp);
    figure.removeEventListener("pointercancel", onCancel);
    cancel();
  };
}
