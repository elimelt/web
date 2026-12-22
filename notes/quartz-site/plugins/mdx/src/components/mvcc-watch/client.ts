// Browser side of the MVCC and watch figure. The reader drags the compaction
// handle and the watcher's handle along the revision line (or moves them with
// the arrow keys), and sends requests from the client rows. Every change goes
// through the model's labAct and redraws the parts render.ts built.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { LAB_BASE, labAct, labInitial, type Lab, type LabAction } from "./model";
import { CW, L, LO, headHtml, keysHtml, lastHtml, rowsHtml, stripInner, stripLabel } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.mw");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const svg = figure.querySelector<SVGSVGElement>("svg.mw-svg")!;
  let lab: Lab = labInitial();
  let dragging: "compact" | "watch" | null = null;
  // The SVG holds focusable sliders now, so it is a group rather than an image.
  svg.setAttribute("role", "group");

  const draw = () => {
    const active = document.activeElement as HTMLElement | null;
    const keepHandle = active && svg.contains(active) ? active.getAttribute("data-handle") : null;
    const keepButton = active instanceof HTMLButtonElement && figure.contains(active) ? active.name : null;
    svg.innerHTML = stripInner(lab, true);
    svg.setAttribute("aria-label", stripLabel(lab));
    part("head").innerHTML = headHtml(lab);
    part("keys").innerHTML = keysHtml(lab);
    part("rows").innerHTML = rowsHtml(lab, true);
    part("last").innerHTML = lastHtml(lab);
    if (keepHandle) svg.querySelector<SVGGElement>(`[data-handle="${keepHandle}"]`)?.focus();
    if (keepButton) {
      const b = figure.querySelector<HTMLButtonElement>(`button[name="${keepButton}"]`);
      if (b && !b.disabled) b.focus();
    }
  };
  const { schedule, cancel } = frameScheduler(draw);
  const act = (a: LabAction, now = false) => {
    const next = labAct(lab, a);
    if (next === lab) return;
    lab = next;
    if (now) draw();
    else schedule();
  };

  const handleValue = (h: "compact" | "watch"): number => (h === "compact" ? Math.max(lab.store.compactRev, LO) : lab.watchFrom);
  const setHandle = (h: "compact" | "watch", v: number) => act(h === "compact" ? { type: "compact", rev: v } : { type: "watch", from: v });

  /** The pointer's cell boundary: compaction takes the revision whose left edge it is, the watch the revision before it. */
  const boundaryAt = (event: PointerEvent): number | null => {
    const pt = svgPoint(svg, event);
    if (!pt) return null;
    return LO + Math.round((pt.x - L) / CW);
  };
  const onDown = (event: PointerEvent) => {
    const target = event.target as Element;
    const g = target.closest<SVGGElement>("[data-handle]");
    const band = target.closest<SVGRectElement>("[data-band]");
    if (!g && !band) return;
    event.preventDefault();
    dragging = (g?.dataset.handle ?? band!.dataset.band) as "compact" | "watch";
    svg.querySelector<SVGGElement>(`[data-handle="${dragging}"]`)?.focus();
    svg.setPointerCapture(event.pointerId);
    // A press on a band moves the handle to the pointer at once.
    if (!g) onMove(event);
  };
  const onMove = (event: PointerEvent) => {
    if (!dragging) return;
    const b = boundaryAt(event);
    if (b === null) return;
    setHandle(dragging, dragging === "compact" ? b : b - 1);
  };
  const onUp = (event: PointerEvent) => {
    dragging = null;
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
  };
  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest<SVGGElement>("[data-handle]");
    if (!g) return;
    const h = g.dataset.handle as "compact" | "watch";
    const v = handleValue(h);
    const to =
      event.key === "ArrowRight" || event.key === "ArrowUp" ? v + 1
      : event.key === "ArrowLeft" || event.key === "ArrowDown" ? v - 1
      : event.key === "PageUp" ? v + 5
      : event.key === "PageDown" ? v - 5
      : event.key === "Home" ? (h === "compact" ? 0 : LAB_BASE)
      : event.key === "End" ? lab.store.rev
      : null;
    if (to === null) return;
    event.preventDefault();
    setHandle(h, to);
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[name]");
    if (!b || !figure.contains(b)) return;
    const map: Record<string, LabAction> = {
      "write-demo": { type: "write", key: "demo" },
      "write-other": { type: "write", key: "other" },
      "b-update": { type: "bUpdate" },
      "b-read": { type: "bRead" },
      lease: { type: "lease" },
      relist: { type: "relist" },
      reset: { type: "reset" },
    };
    const a = map[b.name];
    if (a) act(a, true);
  };

  enableControls(figure);
  draw();
  svg.addEventListener("pointerdown", onDown);
  svg.addEventListener("pointermove", onMove);
  svg.addEventListener("pointerup", onUp);
  svg.addEventListener("pointercancel", onUp);
  svg.addEventListener("keydown", onKey);
  figure.addEventListener("click", onClick);
  button("reset").disabled = false;
  return () => {
    cancel();
    svg.removeEventListener("pointerdown", onDown);
    svg.removeEventListener("pointermove", onMove);
    svg.removeEventListener("pointerup", onUp);
    svg.removeEventListener("pointercancel", onUp);
    svg.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onClick);
  };
}
