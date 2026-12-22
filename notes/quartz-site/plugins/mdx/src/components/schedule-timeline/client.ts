// Browser side of the schedule timeline. With control="swap", clicking a job
// swaps it with its successor; with control="arrival", dragging a job's
// arrival mark (or pressing the arrow keys on it) moves its arrival time and
// reruns every row. Copies with no control are static and need nothing here.

import { enableControls, frameScheduler } from "../../shared/dom";
import { simulate } from "./model";
import { chartHtml, fmt, readoutText, rowsHtml, snapArrival, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.st");
  if (!figure) return () => {};
  const initial: State = JSON.parse(figure.dataset.state ?? "{}");
  if (initial.control === "none") return () => {};
  const s: State = structuredClone(initial);
  const chart = figure.querySelector<HTMLElement>('[data-part="chart"]')!;
  const readout = figure.querySelector<HTMLElement>('[data-part="readout"]');
  const cleanups: (() => void)[] = [];
  const showReadout = () => {
    if (readout) readout.textContent = readoutText(s);
  };

  if (s.control === "swap") {
    const reset = figure.querySelector<HTMLButtonElement>('button[name="reset"]');
    const draw = () => {
      chart.innerHTML = chartHtml(s, true);
      showReadout();
    };
    const total = () => simulate("order", s.jobs, s.rows[0].params, s.order).done.reduce((a, b) => a + b, 0);
    const onClick = (event: Event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>("button[data-pos]");
      if (!button || button.disabled) return;
      const k = Number(button.dataset.pos);
      if (k >= s.order.length - 1) return;
      const before = total();
      const first = s.order[k];
      const second = s.order[k + 1];
      s.order[k] = second;
      s.order[k + 1] = first;
      s.swapped = { first, second, before, after: total() };
      draw();
      chart.querySelector<HTMLButtonElement>(`button[data-pos="${k}"]`)?.focus();
    };
    const onReset = () => {
      s.order = [...initial.order];
      s.swapped = undefined;
      draw();
    };
    chart.addEventListener("click", onClick);
    reset?.addEventListener("click", onReset);
    enableControls(figure);
    draw();
    cleanups.push(() => {
      chart.removeEventListener("click", onClick);
      reset?.removeEventListener("click", onReset);
    });
  }

  if (s.control === "arrival") {
    // Only the rows are redrawn, so the mark being dragged keeps its pointer capture.
    chart.innerHTML = chartHtml(s, true);
    const track = chart.querySelector<HTMLElement>('[data-part="arrivals"]')!;
    const handle = chart.querySelector<HTMLElement>('[data-part="handle"]')!;
    const rows = chart.querySelector<HTMLElement>('[data-part="rows"]')!;
    const draw = () => {
      rows.innerHTML = rowsHtml(s, true);
      showReadout();
    };
    const sched = frameScheduler(draw);
    const setArrival = (t: number) => {
      const v = snapArrival(s, t);
      if (v === s.jobs[s.job].arrival) return;
      s.jobs[s.job].arrival = v;
      const name = `${handle.textContent} arrives at ${fmt(v)}`;
      handle.style.left = `${((v / s.horizon) * 100).toFixed(3)}%`;
      handle.setAttribute("aria-valuenow", String(v));
      handle.setAttribute("aria-valuetext", name);
      handle.title = name;
      sched.schedule();
    };
    const timeAt = (clientX: number) => {
      const box = track.getBoundingClientRect();
      return ((clientX - box.left) / Math.max(box.width, 1)) * s.horizon;
    };
    let dragging = false;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      track.setPointerCapture(e.pointerId);
      handle.focus();
      setArrival(timeAt(e.clientX));
      e.preventDefault();
    };
    const onMove = (e: PointerEvent) => {
      if (dragging) setArrival(timeAt(e.clientX));
    };
    const onUp = (e: PointerEvent) => {
      dragging = false;
      if (track.hasPointerCapture(e.pointerId)) track.releasePointerCapture(e.pointerId);
    };
    const onKey = (e: KeyboardEvent) => {
      const t = s.jobs[s.job].arrival;
      const moves: Record<string, number> = {
        ArrowLeft: t - s.step,
        ArrowDown: t - s.step,
        ArrowRight: t + s.step,
        ArrowUp: t + s.step,
        Home: s.min,
        End: s.max,
      };
      if (!(e.key in moves)) return;
      e.preventDefault();
      setArrival(moves[e.key]);
    };
    track.addEventListener("pointerdown", onDown);
    track.addEventListener("pointermove", onMove);
    track.addEventListener("pointerup", onUp);
    track.addEventListener("pointercancel", onUp);
    handle.addEventListener("keydown", onKey);
    showReadout();
    cleanups.push(() => {
      sched.cancel();
      track.removeEventListener("pointerdown", onDown);
      track.removeEventListener("pointermove", onMove);
      track.removeEventListener("pointerup", onUp);
      track.removeEventListener("pointercancel", onUp);
      handle.removeEventListener("keydown", onKey);
    });
  }

  return () => {
    for (const c of cleanups) c();
  };
}
