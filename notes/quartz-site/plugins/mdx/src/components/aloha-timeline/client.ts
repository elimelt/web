// Browser side of the ALOHA figure. The orange frame is a slider: drag it, or
// click anywhere on the timeline, or focus it and use the arrow keys. The
// protocol buttons and the load select change the run; the timeline and the
// readout are recomputed from the model.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import type { Mode } from "./model";
import { initialState, NARROW_PX, place, readout, spanFor, timeline, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.atl");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.atl-controls")!;
  const select = form.querySelector<HTMLSelectElement>('select[name="load"]')!;
  const plot = part("timeline");
  const s = initialState({ mode: figure.dataset.mode, load: figure.dataset.load, seed: figure.dataset.seed, at: figure.dataset.at });
  let width = W;
  let refocus = false;

  const span = () => spanFor(width);
  const fmt = (t: number) => (s.mode === "slotted" ? `slot ${t}` : `${t.toFixed(2)} frame times`);

  const { schedule, cancel } = frameScheduler(() => {
    for (const b of form.querySelectorAll<HTMLButtonElement>('button[name="mode"]')) b.setAttribute("aria-pressed", String(b.value === s.mode));
    s.t = place(s.mode, s.t, span());
    plot.innerHTML = timeline(s, width);
    part("readout").innerHTML = readout(s, width);
    const me = plot.querySelector<SVGGElement>('[data-part="me"]')!;
    me.setAttribute("tabindex", "0");
    me.setAttribute("role", "slider");
    me.setAttribute("aria-label", "Start of the orange frame");
    me.setAttribute("aria-valuemin", "0");
    me.setAttribute("aria-valuemax", String(span() - 1));
    me.setAttribute("aria-valuenow", String(s.t));
    me.setAttribute("aria-valuetext", fmt(s.t));
    if (refocus) me.focus();
    refocus = false;
  });

  // Pointer: a press on the orange frame grabs it where it was pressed; a
  // press elsewhere on the timeline moves the frame there first.
  let grab: number | null = null;
  const timeAt = (event: PointerEvent): number | null => {
    const svg = plot.querySelector<SVGSVGElement>("svg");
    const p = svg && svgPoint(svg, event);
    if (!p) return null;
    return ((p.x - 8) / (width - 16)) * span();
  };
  const onDown = (event: PointerEvent) => {
    const t = timeAt(event);
    if (t === null || event.button !== 0) return;
    const onMe = (event.target as Element).closest('[data-part="me"]');
    grab = onMe ? t - s.t : 0.5;
    s.t = place(s.mode, t - grab, span());
    plot.setPointerCapture(event.pointerId);
    refocus = true;
    event.preventDefault();
    schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (grab === null) return;
    const t = timeAt(event);
    if (t === null) return;
    s.t = place(s.mode, t - grab, span());
    refocus = true;
    schedule();
  };
  const onUp = () => {
    grab = null;
  };
  const onKey = (event: KeyboardEvent) => {
    if (!(event.target as Element).closest('[data-part="me"]')) return;
    const step = s.mode === "slotted" ? 1 : event.shiftKey ? 1 : 0.1;
    const moves: Record<string, number> = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step, PageDown: -2, PageUp: 2 };
    if (event.key in moves) s.t = place(s.mode, s.t + moves[event.key], span());
    else if (event.key === "Home") s.t = 0;
    else if (event.key === "End") s.t = span() - 1;
    else return;
    event.preventDefault();
    refocus = true;
    schedule();
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="mode"]');
    if (!b) return;
    s.mode = b.value as Mode;
    schedule();
  };
  const onChange = () => {
    s.li = Number(select.value);
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  // The build renders the wide layout; a narrow figure redraws with a shorter
  // window and a narrower coordinate system so labels stay legible.
  const ro = new ResizeObserver(() => {
    const now = plot.clientWidth < NARROW_PX ? W_NARROW : W;
    if (now !== width) {
      width = now;
      schedule();
    }
  });
  ro.observe(figure);

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  form.addEventListener("click", onClick);
  select.addEventListener("change", onChange);
  form.addEventListener("submit", onSubmit);
  enableControls(figure);
  schedule();
  return () => {
    cancel();
    ro.disconnect();
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    form.removeEventListener("click", onClick);
    select.removeEventListener("change", onChange);
    form.removeEventListener("submit", onSubmit);
  };
}
