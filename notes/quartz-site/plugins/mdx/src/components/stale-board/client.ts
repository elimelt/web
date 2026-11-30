// Browser side of the stale load board figure: Play animates the live run,
// Step places one request, and the sliders restart the run and recompute the
// mean response times.

import { enableControls, frameScheduler, lookup, prefersReducedMotion, whenVisible } from "../../shared/dom";
import { clockText, initialState, live, NARROW_PX, newRun, periodText, pctText, result, resultNote, RHO_STEPS, summaries, T_STEPS, W, W_NARROW } from "./render";

const SIM_PER_SECOND = 2; // simulated mean service times per second of wall time

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sb");
  if (!figure) return () => {};
  const { part, output, button } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.sb-controls")!;
  const s = initialState({ T: figure.dataset.t, rho: figure.dataset.rho });
  let run = newRun(s);
  let sums = summaries(s);
  let playing = false;
  let visible = false;
  let raf = 0;
  let lastFrame = 0;
  const width = () => (figure.clientWidth < NARROW_PX ? W_NARROW : W);

  const drawLive = () => {
    part("clock").textContent = clockText(run);
    part("live").innerHTML = live(run, width());
  };
  const { schedule, cancel } = frameScheduler(() => {
    output("T-out").value = periodText(s.T);
    output("rho-out").value = pctText(s.rho);
    drawLive();
    part("result").innerHTML = result(s, sums, width());
    part("note").textContent = resultNote(s);
  });

  const setPlaying = (on: boolean) => {
    playing = on;
    button("play").textContent = on ? "Pause" : "Play";
    if (on && visible && !raf) {
      lastFrame = 0;
      raf = requestAnimationFrame(tick);
    }
  };
  const tick = (now: number) => {
    raf = 0;
    if (!playing || !visible) return;
    const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0;
    lastFrame = now;
    run.advance(run.t + dt * SIM_PER_SECOND);
    drawLive();
    raf = requestAnimationFrame(tick);
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "play") setPlaying(!playing);
    else if (b.name === "step") {
      setPlaying(false);
      run.advance(Infinity, run.arrivals + 1);
      drawLive();
    }
  };
  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    const v = Number(el.value);
    if (el.name === "T") s.T = T_STEPS[v];
    else if (el.name === "rho") s.rho = RHO_STEPS[v];
    else return;
    run = newRun(s);
    sums = summaries(s);
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  let narrow = false;
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);

  const stopVisible = whenVisible(figure, (v) => {
    visible = v;
    if (v && playing && !raf) {
      lastFrame = 0;
      raf = requestAnimationFrame(tick);
    }
  });

  enableControls(figure);
  figure.addEventListener("click", onClick);
  form.addEventListener("input", onInput);
  form.addEventListener("submit", onSubmit);
  if (!prefersReducedMotion()) setPlaying(true);
  return () => {
    playing = false;
    if (raf) cancelAnimationFrame(raf);
    cancel();
    ro.disconnect();
    stopVisible();
    figure.removeEventListener("click", onClick);
    form.removeEventListener("input", onInput);
    form.removeEventListener("submit", onSubmit);
  };
}
