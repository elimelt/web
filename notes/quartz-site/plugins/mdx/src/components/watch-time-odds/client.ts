// Browser side of the watch-time odds figure: the reader toggles clicks and
// drags watch times on the impression strips, and every edit refits the
// weighted logistic regression and redraws the table and the ranking.

import { frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { clampT, fit, opening, setTime, T_STEP, toggle, type Impression } from "./model";
import { ranking, status, strip, summary, table, timeAt } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.watch-time-odds");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let logs: Impression[][] = opening();
  let focus: { v: number; i: number } | null = null;

  const draw = () => {
    const f = fit(logs);
    logs.forEach((log, v) => {
      part(`strip${v}`).innerHTML = strip(v, log, true);
      part(`sum${v}`).textContent = summary(log);
    });
    part("table").innerHTML = table(logs, f);
    part("rank").innerHTML = ranking(logs, f);
    part("status").textContent = status(logs, f);
    if (focus) part(`strip${focus.v}`).querySelector<SVGGElement>(`.wto-col[data-i="${focus.i}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const edit = (v: number, next: Impression[]) => {
    logs = logs.map((log, j) => (j === v ? next : log));
    schedule();
  };

  // Pointer: a press without movement toggles the click; a vertical drag sets
  // the watch time from the pointer's height, clicking the impression first.
  let drag: { v: number; i: number; y0: number; moved: boolean; id: number } | null = null;
  const onDown = (event: PointerEvent) => {
    const col = (event.target as Element).closest(".wto-col");
    if (!col || event.button !== 0) return;
    const v = Number(col.closest(".wto-video")!.getAttribute("data-video"));
    const i = Number(col.getAttribute("data-i"));
    drag = { v, i, y0: event.clientY, moved: false, id: event.pointerId };
    focus = { v, i };
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved && Math.abs(event.clientY - drag.y0) < 4) return;
    drag.moved = true;
    // The strip is redrawn on every edit, so look the SVG up each time.
    const svg = part(`strip${drag.v}`).querySelector<SVGSVGElement>("svg");
    const p = svg && svgPoint(svg, event);
    if (!p) return;
    edit(drag.v, setTime(logs[drag.v], drag.i, timeAt(drag.i, p.y)));
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved) edit(drag.v, toggle(logs[drag.v], drag.i));
    drag = null;
  };

  const onKey = (event: KeyboardEvent) => {
    const col = (event.target as Element).closest(".wto-col");
    if (!col) return;
    const v = Number(col.closest(".wto-video")!.getAttribute("data-video"));
    const i = Number(col.getAttribute("data-i"));
    const t = logs[v][i];
    const step = event.shiftKey ? 6 * T_STEP : T_STEP;
    focus = { v, i };
    if (event.key === "Enter" || event.key === " ") edit(v, toggle(logs[v], i));
    else if (event.key === "ArrowUp") edit(v, setTime(logs[v], i, t === null ? step : t + step));
    else if (event.key === "ArrowDown") {
      if (t !== null) edit(v, setTime(logs[v], i, clampT(t - step)));
    } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      const j = i + (event.key === "ArrowRight" ? 1 : -1);
      if (j < 0 || j >= logs[v].length) return;
      focus = { v, i: j };
      part(`strip${v}`).querySelector<SVGGElement>(`.wto-col[data-i="${j}"]`)?.focus();
    } else return;
    event.preventDefault();
  };

  const onReset = () => {
    logs = opening();
    focus = null;
    schedule();
  };

  const strips = [part("strip0"), part("strip1")];
  for (const s of strips) {
    s.addEventListener("pointerdown", onDown);
    s.addEventListener("pointermove", onMove);
    s.addEventListener("pointerup", onUp);
    s.addEventListener("pointercancel", onUp);
    s.addEventListener("keydown", onKey);
  }
  const reset = button("reset");
  reset.addEventListener("click", onReset);
  reset.disabled = false;
  draw();

  return () => {
    for (const s of strips) {
      s.removeEventListener("pointerdown", onDown);
      s.removeEventListener("pointermove", onMove);
      s.removeEventListener("pointerup", onUp);
      s.removeEventListener("pointercancel", onUp);
      s.removeEventListener("keydown", onKey);
    }
    reset.removeEventListener("click", onReset);
    cancel();
  };
}
