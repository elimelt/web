// Browser side of the backpropagation figure. The page already holds the
// first flower's network with the steepest edge selected; this makes the
// edges selectable (pointer, or the arrow keys once one has focus) and the
// input tracks draggable, and recomputes the forward and backward pass after
// every change.

import { frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { RANGE_CM, compute, edgeIds, toCm, trained, withInput, type ParamId, type Params } from "./model";
import { check, cmAt, diagram, startEdge, startFlower, summary } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.bk");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const svg = part("svg") as unknown as SVGSVGElement;
  const flowerSel = figure.querySelector<HTMLSelectElement>('select[name="flower"]')!;
  const restore = button("restore");
  const ids = edgeIds();

  let flower = startFlower(figure.dataset.flower);
  let P: Params = trained(flower);
  let sel: ParamId = startEdge(figure.dataset.param, compute(P));
  let hover: ParamId | null = null;
  let dragging = -1;
  /** Where keyboard focus goes after the next redraw, when it should not stay where it was. */
  let focusNext: string | null = null;

  const draw = () => {
    const pass = compute(P);
    const shown = hover ?? sel;
    // the redraw replaces the focused element; give focus back to its successor
    const active = document.activeElement;
    let key: string | null = null;
    if (active && svg.contains(active)) {
      const id = active.getAttribute("data-param");
      const input = active.getAttribute("data-input");
      key = id ? `[data-param="${id}"]` : input ? `[data-input="${input}"]` : null;
    }
    if (focusNext) key = focusNext;
    focusNext = null;
    svg.innerHTML = diagram(P, pass, shown, true);
    // keyboard focus stays on the selected edge even while the pointer previews another
    for (const hit of svg.querySelectorAll<SVGElement>(".bk-hit")) hit.setAttribute("tabindex", hit.dataset.param === sel ? "0" : "-1");
    if (key) svg.querySelector<SVGElement>(key)?.focus();
    part("summary").textContent = summary(P, pass);
    part("check").innerHTML = check(P, pass, shown);
    const fresh = trained(flower).x;
    restore.disabled = P.x.every((v, i) => v === fresh[i]);
  };
  const sched = frameScheduler(draw);

  const select = (id: ParamId) => {
    sel = id;
    hover = null;
    figure.dataset.param = id;
    sched.schedule();
  };

  const setInput = (i: number, cm: number) => {
    const [lo, hi] = RANGE_CM[i];
    P = withInput(P, i, Math.min(hi, Math.max(lo, cm)));
    sched.schedule();
  };

  const dragTo = (event: PointerEvent) => {
    const p = svgPoint(svg, event);
    if (p && dragging >= 0) setInput(dragging, cmAt(dragging, p.x));
  };

  const onDown = (event: PointerEvent) => {
    const target = event.target as Element;
    const slider = target.closest<SVGElement>(".bk-in");
    if (slider) {
      dragging = Number(slider.getAttribute("data-input"));
      svg.setPointerCapture(event.pointerId);
      (slider as SVGElement).focus();
      event.preventDefault();
      dragTo(event);
      return;
    }
    const id = target.closest<SVGElement>(".bk-hit")?.getAttribute("data-param");
    if (id) select(id);
  };
  const onMove = (event: PointerEvent) => {
    if (dragging >= 0) {
      dragTo(event);
      return;
    }
    if (event.pointerType !== "mouse") return;
    const id = (event.target as Element).closest<SVGElement>(".bk-hit")?.getAttribute("data-param") ?? null;
    if (id !== hover) {
      hover = id === sel ? null : id;
      sched.schedule();
    }
  };
  const onUp = (event: PointerEvent) => {
    if (dragging < 0) return;
    dragging = -1;
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
  };
  const onLeave = () => {
    if (hover !== null) {
      hover = null;
      sched.schedule();
    }
  };

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const slider = target.closest<SVGElement>(".bk-in");
    if (slider) {
      const i = Number(slider.getAttribute("data-input"));
      const cm = toCm(P, i);
      const [lo, hi] = RANGE_CM[i];
      const to: Record<string, number> = {
        ArrowRight: cm + 0.1,
        ArrowUp: cm + 0.1,
        ArrowLeft: cm - 0.1,
        ArrowDown: cm - 0.1,
        PageUp: cm + 0.5,
        PageDown: cm - 0.5,
        Home: lo,
        End: hi,
      };
      if (event.key in to) {
        event.preventDefault();
        setInput(i, to[event.key]);
      }
      return;
    }
    const id = target.getAttribute("data-param");
    if (!id) return;
    const at = ids.indexOf(id);
    const next: Record<string, number> = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: ids.length - 1 };
    if (event.key in next) {
      event.preventDefault();
      const to = ids[(next[event.key] + ids.length) % ids.length];
      focusNext = `[data-param="${to}"]`;
      select(to);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      select(id);
    }
  };
  const onFocus = (event: FocusEvent) => {
    const id = (event.target as Element).getAttribute?.("data-param");
    if (id && id !== sel) select(id);
  };

  const onFlower = () => {
    flower = startFlower(flowerSel.value);
    P = trained(flower);
    figure.dataset.flower = String(flower);
    sched.schedule();
  };
  const onRestore = () => {
    P = trained(flower);
    sched.schedule();
  };

  svg.addEventListener("pointerdown", onDown);
  svg.addEventListener("pointermove", onMove);
  svg.addEventListener("pointerup", onUp);
  svg.addEventListener("pointercancel", onUp);
  svg.addEventListener("pointerleave", onLeave);
  svg.addEventListener("keydown", onKey);
  svg.addEventListener("focusin", onFocus);
  flowerSel.addEventListener("change", onFlower);
  restore.addEventListener("click", onRestore);
  flowerSel.disabled = false;
  figure.classList.add("bk-live");
  draw();

  return () => {
    svg.removeEventListener("pointerdown", onDown);
    svg.removeEventListener("pointermove", onMove);
    svg.removeEventListener("pointerup", onUp);
    svg.removeEventListener("pointercancel", onUp);
    svg.removeEventListener("pointerleave", onLeave);
    svg.removeEventListener("keydown", onKey);
    svg.removeEventListener("focusin", onFocus);
    flowerSel.removeEventListener("change", onFlower);
    restore.removeEventListener("click", onRestore);
    sched.cancel();
  };
}
