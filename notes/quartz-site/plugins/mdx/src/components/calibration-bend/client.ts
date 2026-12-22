// Browser side of the calibration-bend figure: dragging a control point (or
// moving it with the arrow keys) bends the map from p to q, and the metrics
// and the rank-order verdict are recomputed from the recorded histogram.

import { frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { Y_MAX, Y_MIN, initialState, plot, PRESETS, table, verdict, zOfY, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.calibration-bend");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const iso = input("iso");
  let s: State = { ...initialState(figure.dataset.preset ?? "raw"), iso: iso.checked };
  let focus: number | null = null;
  let full = true;

  const draw = () => {
    part("plot").innerHTML = plot(s, true);
    if (full) {
      part("table").innerHTML = table(s);
      part("verdict").textContent = verdict(s);
      part("data").textContent = `Predictions of logistic regression ${PRESETS[s.preset].data}.`;
      for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="preset"]')) b.setAttribute("aria-pressed", String(b.value === s.preset));
    }
    full = true;
    if (focus !== null) part("plot").querySelector<SVGGElement>(`.cb-handle[data-j="${focus}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const setY = (j: number, y: number) => {
    const ys = s.curve.ys.map((old, i) => (i === j ? Math.min(Y_MAX, Math.max(Y_MIN, Math.round(y * 100) / 100)) : old));
    s = { ...s, curve: { xs: s.curve.xs, ys } };
    schedule();
  };

  let drag: { j: number; id: number } | null = null;
  const plotEl = part("plot");
  const onDown = (event: PointerEvent) => {
    const handle = (event.target as Element).closest(".cb-handle");
    if (!handle || event.button !== 0) return;
    drag = { j: Number(handle.getAttribute("data-j")), id: event.pointerId };
    focus = drag.j;
    plotEl.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const svg = plotEl.querySelector<SVGSVGElement>("svg");
    const p = svg && svgPoint(svg, event);
    if (p) setY(drag.j, zOfY(p.y));
  };
  const onUp = (event: PointerEvent) => {
    if (drag && event.pointerId === drag.id) drag = null;
  };
  const onKey = (event: KeyboardEvent) => {
    const handle = (event.target as Element).closest(".cb-handle");
    if (!handle) return;
    const j = Number(handle.getAttribute("data-j"));
    const step = event.shiftKey ? 0.5 : 0.1;
    focus = j;
    if (event.key === "ArrowUp") setY(j, s.curve.ys[j] + step);
    else if (event.key === "ArrowDown") setY(j, s.curve.ys[j] - step);
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const k = j + (event.key === "ArrowRight" ? 1 : -1);
      if (k < 0 || k >= s.curve.xs.length) return;
      focus = k;
      plotEl.querySelector<SVGGElement>(`.cb-handle[data-j="${k}"]`)?.focus();
    } else return;
    event.preventDefault();
  };
  const onFocusOut = (event: FocusEvent) => {
    if (!plotEl.contains(event.relatedTarget as Node | null)) focus = null;
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="preset"]');
    if (!b) return;
    s = { ...initialState(b.value), iso: s.iso };
    focus = null;
    schedule();
  };
  const onInput = (event: Event) => {
    if (event.target !== iso) return;
    s = { ...s, iso: iso.checked };
    schedule();
  };

  plotEl.addEventListener("pointerdown", onDown);
  plotEl.addEventListener("pointermove", onMove);
  plotEl.addEventListener("pointerup", onUp);
  plotEl.addEventListener("pointercancel", onUp);
  plotEl.addEventListener("keydown", onKey);
  plotEl.addEventListener("focusout", onFocusOut);
  figure.addEventListener("click", onClick);
  figure.addEventListener("input", onInput);
  for (const c of figure.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button, input")) c.disabled = false;
  draw();

  return () => {
    plotEl.removeEventListener("pointerdown", onDown);
    plotEl.removeEventListener("pointermove", onMove);
    plotEl.removeEventListener("pointerup", onUp);
    plotEl.removeEventListener("pointercancel", onUp);
    plotEl.removeEventListener("keydown", onKey);
    plotEl.removeEventListener("focusout", onFocusOut);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", onInput);
    cancel();
  };
}
