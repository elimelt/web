// Browser side of the stable lattice figure: dragging a name within a row (or
// moving it with the arrow keys) edits that preference list, and the stable
// matchings, their lattice and both Gale-Shapley results are recomputed.

import { enableControls } from "../../shared/dom";
import { lattice, reorder } from "./model";
import { chips, initialState, latticeHeight, latticeSvg, LW, selectedText, summary, type Side, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.stable-lattice");
  if (!figure) return () => {};
  const state: State = initialState(figure.dataset.preset);
  const svg = figure.querySelector<SVGSVGElement>('[data-part="lattice"]')!;
  const rows = [...figure.querySelectorAll<HTMLElement>("[data-chips]")];
  const part = (name: string) => figure.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  let drag: { side: Side; row: number; key: string; box: HTMLElement; pointer: number } | null = null;

  const draw = (focusKey?: string) => {
    const active = document.activeElement;
    const key = focusKey ?? (active && figure.contains(active) ? active.closest("[data-key]")?.getAttribute("data-key") : null);
    const lat = lattice(state.prefs);
    if (state.selected && !lat.nodes.some((n) => n.key === state.selected)) state.selected = null;
    for (const box of rows) {
      const [side, row] = box.dataset.chips!.split("-");
      box.innerHTML = chips(state, lat, side as Side, Number(row), false);
    }
    const h = latticeHeight(lat);
    svg.setAttribute("viewBox", `0 0 ${LW} ${h}`);
    svg.style.aspectRatio = `${LW}/${h}`;
    svg.innerHTML = latticeSvg(state, lat, true);
    part("summary").textContent = summary(state, lat);
    part("selected").textContent = selectedText(state, lat);
    if (drag) figure.querySelector(`[data-key="${drag.key}"]`)?.classList.add("stable-lattice-dragging");
    if (key) figure.querySelector<HTMLElement | SVGElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  };

  const move = (side: Side, row: number, from: number, to: number) => {
    const list = state.prefs[side][row];
    if (to < 0 || to >= list.length || to === from) return false;
    state.prefs[side][row] = reorder(list, from, to);
    return true;
  };

  const onPointerDown = (event: PointerEvent) => {
    const chip = (event.target as Element).closest<HTMLButtonElement>("button[data-idx]");
    if (!chip || chip.disabled || event.button !== 0) return;
    const box = chip.parentElement as HTMLElement;
    drag = { side: chip.dataset.side as Side, row: Number(chip.dataset.row), key: chip.dataset.key!, box, pointer: event.pointerId };
    box.setPointerCapture(event.pointerId);
    chip.classList.add("stable-lattice-dragging");
    chip.focus({ preventScroll: true });
    event.preventDefault();
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const buttons = [...drag.box.querySelectorAll<HTMLButtonElement>("button[data-idx]")];
    const from = buttons.findIndex((b) => b.dataset.key === drag!.key);
    // The new place is the number of other names whose centre lies left of the pointer.
    let to = 0;
    buttons.forEach((b, i) => {
      if (i === from) return;
      const r = b.getBoundingClientRect();
      if (r.left + r.width / 2 < event.clientX) to++;
    });
    if (move(drag.side, drag.row, from, to)) draw(drag.key);
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const key = drag.key;
    drag = null;
    figure.querySelector(`[data-key="${key}"]`)?.classList.remove("stable-lattice-dragging");
  };

  const select = (key: string) => {
    state.selected = key;
    draw(key);
  };

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const chip = target.closest<HTMLButtonElement>("button[data-idx]");
    if (chip && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const from = Number(chip.dataset.idx);
      if (move(chip.dataset.side as Side, Number(chip.dataset.row), from, from + (event.key === "ArrowLeft" ? -1 : 1))) draw(chip.dataset.key);
      return;
    }
    const node = target.closest<SVGGElement>(".stable-lattice-node");
    if (node && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      select(node.dataset.key!);
    }
  };

  const onClick = (event: MouseEvent) => {
    const node = (event.target as Element).closest<SVGGElement>(".stable-lattice-node");
    if (node) select(node.dataset.key!);
  };

  for (const box of rows) {
    box.addEventListener("pointerdown", onPointerDown);
    box.addEventListener("pointermove", onPointerMove);
    box.addEventListener("pointerup", onPointerUp);
    box.addEventListener("pointercancel", onPointerUp);
  }
  figure.addEventListener("keydown", onKey);
  svg.addEventListener("click", onClick);
  enableControls(figure);
  draw();

  return () => {
    for (const box of rows) {
      box.removeEventListener("pointerdown", onPointerDown);
      box.removeEventListener("pointermove", onPointerMove);
      box.removeEventListener("pointerup", onPointerUp);
      box.removeEventListener("pointercancel", onPointerUp);
    }
    figure.removeEventListener("keydown", onKey);
    svg.removeEventListener("click", onClick);
  };
}
