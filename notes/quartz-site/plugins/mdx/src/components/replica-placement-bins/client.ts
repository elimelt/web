// Browser side of the replica placement figure. A chip is selected by click
// or Enter and moved by clicking a node (or the tray), by pressing 1 to 6
// (0 for the tray), or by dragging it with a mouse. Fail buttons on the bins
// and the pair grid choose the failed nodes. Every part is recomputed by the
// model after each change.

import { enableControls, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { copysets, move, NODES, random, ring, tray } from "./model";
import { initialState, parts, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.replica-placement-bins");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const bins = part("bins");
  const checks = part("checks");
  const table = part("table");
  const pairs = part("pairs");
  const status = part("status");
  let state: State = initialState();
  let deals = 0;

  const draw = (focus?: string) => {
    const p = parts(state, false);
    bins.innerHTML = p.bins;
    checks.innerHTML = p.checks;
    table.innerHTML = p.table;
    pairs.innerHTML = p.pairs;
    status.innerHTML = p.status;
    if (focus) figure.querySelector<HTMLElement>(focus)?.focus();
  };

  const place = (node: number, focusChip: boolean) => {
    if (state.selected < 0) return;
    const c = state.selected;
    state = { ...state, pl: move(state.pl, c, node) };
    draw(focusChip ? `button[name="chip"][value="${c}"]` : undefined);
  };

  let drag: { chip: number; x: number; y: number; moved: boolean; id: number } | null = null;
  let suppressClick = false;

  const onClick = (event: MouseEvent) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const target = event.target as Element;
    const b = target.closest("button");
    if (b && !b.disabled && figure.contains(b)) {
      const v = b.value;
      if (b.name === "chip") {
        const c = Number(v);
        state = { ...state, selected: state.selected === c ? -1 : c };
        draw(`button[name="chip"][value="${c}"]`);
      } else if (b.name === "place") {
        place(Number(v), false);
        draw(`button[name="place"][value="${v}"]`);
      } else if (b.name === "fail") {
        const n = Number(v);
        const failed = state.failed.includes(n) ? state.failed.filter((x) => x !== n) : [...state.failed, n].sort((a, z) => a - z);
        state = { ...state, failed };
        draw(`button[name="fail"][value="${v}"]`);
      } else if (b.name === "pair") {
        const pair = v.split(",").map(Number);
        const same = state.failed.length === 2 && pair.every((n) => state.failed.includes(n));
        state = { ...state, failed: same ? [] : pair };
        draw(`button[name="pair"][value="${v}"]`);
      } else if (b.name === "preset") {
        let pl = state.pl;
        if (v === "ring") pl = ring();
        else if (v === "copysets") pl = copysets();
        else if (v === "tray") pl = tray();
        else if (v === "random") pl = random(mulberry32(7919 * ++deals));
        state = { ...state, pl, selected: -1 };
        draw(`button[name="preset"][value="${v}"]`);
      }
      return;
    }
    // A click on a bin or the tray outside its buttons places the selected chip.
    const zone = target.closest<HTMLElement>(".replica-placement-bins-bin, .replica-placement-bins-tray");
    if (zone && state.selected >= 0) {
      const n = Number(zone.querySelector<HTMLElement>("[data-node]")?.dataset.node ?? zone.dataset.node);
      place(n, false);
    }
  };

  const onKey = (event: KeyboardEvent) => {
    if (state.selected < 0) return;
    if (event.key === "Escape") {
      const c = state.selected;
      state = { ...state, selected: -1 };
      draw(`button[name="chip"][value="${c}"]`);
      return;
    }
    if (!/^[0-6]$/.test(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const n = Number(event.key) - 1;
    if (n >= NODES) return;
    place(n, true);
  };

  const onDown = (event: PointerEvent) => {
    if (event.pointerType === "touch" || event.button !== 0) return;
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="chip"]');
    if (!b || b.disabled) return;
    drag = { chip: Number(b.value), x: event.clientX, y: event.clientY, moved: false, id: event.pointerId };
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6) {
      drag.moved = true;
      figure.classList.add("replica-placement-bins-dragging");
      state = { ...state, selected: drag.chip };
      draw();
    }
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    figure.classList.remove("replica-placement-bins-dragging");
    if (!d.moved) return;
    suppressClick = true;
    window.setTimeout(() => (suppressClick = false), 0);
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const zone = under?.closest<HTMLElement>(".replica-placement-bins-bin, .replica-placement-bins-tray");
    if (!zone || !figure.contains(zone)) return;
    const n = Number(zone.querySelector<HTMLElement>("[data-node]")?.dataset.node ?? zone.dataset.node);
    state = { ...state, selected: d.chip };
    place(n, false);
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  figure.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    figure.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
}
