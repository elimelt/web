// Browser side of the virtqueue figure. The timeline is a two-dimensional
// slider: a click or drag picks the tick (x) and the run (y), the arrow keys
// move the tick and Up and Down switch the run. A row's button in the totals
// table picks the batch size. Every change redraws the timeline's contents
// and the state panel for that run at that tick; runs are simulated once per
// setting and cached.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { MAX_TICKS } from "./model";
import { actors, counts, eventIdxAt, eventText, frames, NARROW, rings, tickAt, timelineBody, timelineValue, WIDE, where, type Layout } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.vq");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  // the wide and the narrow drawing of the timeline; CSS shows one
  const svgs = [...part("timeline").querySelectorAll<SVGSVGElement>("svg.vq-tl")];
  if (!svgs.length) return () => {};
  const layout = (svg: SVGSVGElement): Layout => (svg.dataset.layout === "narrow" ? NARROW : WIDE);
  const batchButtons = [...figure.querySelectorAll<HTMLButtonElement>('button[name="batch"]')];
  let eventIdx = figure.dataset.ei === "true";
  let batch = Number(figure.dataset.batch) || 1;
  let tick = Number(figure.dataset.tick) || 0;

  const draw = () => {
    const s = frames({ eventIdx, batch })[tick];
    for (const svg of svgs) {
      svg.innerHTML = timelineBody(batch, eventIdx, tick, layout(svg));
      svg.setAttribute("aria-valuenow", String(tick));
      svg.setAttribute("aria-valuetext", timelineValue(batch, eventIdx, tick));
    }
    part("where").innerHTML = where(batch, eventIdx, tick);
    part("rings").innerHTML = rings(s, eventIdx);
    part("actors").innerHTML = actors(s);
    part("counts").innerHTML = counts(s);
    part("event").textContent = eventText(s);
    for (const b of batchButtons) {
      const on = Number(b.value) === batch;
      b.setAttribute("aria-pressed", String(on));
      b.closest("tr")?.classList.toggle("vq-chosen", on);
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  const pick = (svg: SVGSVGElement, event: PointerEvent, setRun: boolean) => {
    const p = svgPoint(svg, event);
    if (!p) return;
    tick = tickAt(p.x, layout(svg));
    if (setRun) eventIdx = eventIdxAt(p.y);
    schedule();
  };
  let dragging = false;
  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const svg = event.currentTarget as SVGSVGElement;
    dragging = true;
    svg.setPointerCapture(event.pointerId);
    svg.focus();
    pick(svg, event, true);
  };
  const onMove = (event: PointerEvent) => {
    if (dragging) pick(event.currentTarget as SVGSVGElement, event, false);
  };
  const onUp = () => {
    dragging = false;
  };
  const onKey = (event: KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };
    if (event.key in steps) tick = Math.max(0, Math.min(MAX_TICKS, tick + steps[event.key]));
    else if (event.key === "Home") tick = 0;
    else if (event.key === "End") tick = MAX_TICKS;
    else if (event.key === "ArrowUp") eventIdx = false;
    else if (event.key === "ArrowDown") eventIdx = true;
    else return;
    event.preventDefault();
    schedule();
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="batch"]');
    if (!b || !figure.contains(b)) return;
    batch = Number(b.value) || 1;
    schedule();
  };

  for (const svg of svgs) {
    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerup", onUp);
    svg.addEventListener("pointercancel", onUp);
    svg.addEventListener("keydown", onKey);
    svg.setAttribute("tabindex", "0");
    svg.removeAttribute("aria-disabled");
  }
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    for (const svg of svgs) {
      svg.removeEventListener("pointerdown", onDown);
      svg.removeEventListener("pointermove", onMove);
      svg.removeEventListener("pointerup", onUp);
      svg.removeEventListener("pointercancel", onUp);
      svg.removeEventListener("keydown", onKey);
    }
    figure.removeEventListener("click", onClick);
  };
}
