// Browser side of the water-filling figure: the budget slider and draggable
// noise levels both rerun the KKT solution and redraw the chart.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { DEFAULT_ALPHA, DEFAULT_BUDGET, clampAlpha, waterfill } from "./model";
import { alphaAt, budgetLabel, chart, readoutText } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.wf");
  if (!figure) return () => {};
  const { input, output, part, button } = lookup(figure);
  const slider = input("budget");
  const reset = button("reset");
  const plot = part("chart");
  const alpha = [...DEFAULT_ALPHA];
  let dragging = -1;
  let focused = -1;

  const draw = () => {
    const budget = Number(slider.value);
    output("budget-out").value = budgetLabel(budget);
    const s = waterfill(alpha, budget);
    plot.innerHTML = chart(alpha, s, true);
    part("readout").innerHTML = readoutText(alpha, s);
    if (focused >= 0) plot.querySelector<SVGGElement>(`g.wf-bar[data-index="${focused}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const setFrom = (event: PointerEvent) => {
    const svg = plot.querySelector<SVGSVGElement>("svg");
    const p = svg && svgPoint(svg, event);
    if (!p || dragging < 0) return;
    alpha[dragging] = clampAlpha(alphaAt(p.y));
    schedule();
  };
  const onDown = (event: PointerEvent) => {
    const bar = (event.target as Element).closest<SVGGElement>("g.wf-bar");
    if (!bar) return;
    event.preventDefault();
    dragging = Number(bar.dataset.index);
    focused = -1;
    plot.setPointerCapture(event.pointerId);
    setFrom(event);
  };
  const onMove = (event: PointerEvent) => {
    if (dragging >= 0) setFrom(event);
  };
  const onUp = (event: PointerEvent) => {
    dragging = -1;
    if (plot.hasPointerCapture(event.pointerId)) plot.releasePointerCapture(event.pointerId);
  };
  const onKey = (event: KeyboardEvent) => {
    const bar = (event.target as Element).closest<SVGGElement>("g.wf-bar");
    if (!bar) return;
    const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const i = Number(bar.dataset.index);
    alpha[i] = clampAlpha(alpha[i] + step);
    focused = i;
    draw();
  };
  const onFocusOut = () => {
    // A redraw replaces the bars; only forget the focus when it really leaves.
    requestAnimationFrame(() => {
      if (!plot.contains(document.activeElement)) focused = -1;
    });
  };
  const onReset = () => {
    alpha.splice(0, alpha.length, ...DEFAULT_ALPHA);
    slider.value = String(DEFAULT_BUDGET);
    draw();
  };

  slider.addEventListener("input", schedule);
  reset.addEventListener("click", onReset);
  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  plot.addEventListener("focusout", onFocusOut);
  enableControls(figure);
  draw();
  return () => {
    slider.removeEventListener("input", schedule);
    reset.removeEventListener("click", onReset);
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    plot.removeEventListener("focusout", onFocusOut);
    cancel();
  };
}
