// Browser side of the VMI figure: reruns the introspection over the recorded
// memory once, then Step, Play and Reset move through it. Play advances a
// phase at a time, then one task per tick, and holds while the figure is off
// screen.

import { enableControls, lookup, prefersReducedMotion, whenVisible } from "../../shared/dom";
import { lastStep, PHASE_STEPS, run } from "./model";
import { body, position, summary } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.vw");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const pos = figure.querySelector<HTMLOutputElement>('output[name="pos"]');
  const stepB = button("step");
  const playB = button("play");
  const resetB = button("reset");
  const r = run();
  const last = lastStep(r);
  let step = Math.max(0, Math.min(last, Number(figure.dataset.step) || 0));
  let playing = false;
  let visible = true;
  let timer = 0;

  const draw = () => {
    figure.dataset.step = String(step);
    part("body").innerHTML = body(r, step);
    const s = part("summary");
    s.textContent = summary(r, step);
    s.dataset.done = String(step >= last);
    if (pos) pos.value = position(r, step);
    stepB.disabled = step >= last;
    resetB.disabled = step === 0 && !playing;
    playB.textContent = playing ? "Pause" : step >= last ? "Replay" : "Play";
    playB.setAttribute("aria-pressed", String(playing));
  };

  const delay = () => (step < PHASE_STEPS ? 1600 : step === PHASE_STEPS ? 1200 : prefersReducedMotion() ? 700 : 260);
  const clear = () => {
    if (timer) window.clearTimeout(timer);
    timer = 0;
  };
  const arm = () => {
    clear();
    if (playing && visible) timer = window.setTimeout(tick, delay());
  };
  const tick = () => {
    timer = 0;
    if (!playing) return;
    step = Math.min(last, step + 1);
    if (step >= last) playing = false;
    draw();
    arm();
  };

  const onStep = () => {
    playing = false;
    clear();
    step = Math.min(last, step + 1);
    draw();
  };
  const onPlay = () => {
    if (playing) {
      playing = false;
      clear();
    } else {
      if (step >= last) step = 0;
      playing = true;
      arm();
    }
    draw();
  };
  const onReset = () => {
    playing = false;
    clear();
    step = 0;
    draw();
  };

  stepB.addEventListener("click", onStep);
  playB.addEventListener("click", onPlay);
  resetB.addEventListener("click", onReset);
  const unwatch = whenVisible(figure, (v) => {
    visible = v;
    if (v) arm();
    else clear();
  });
  enableControls(figure);
  draw();
  return () => {
    clear();
    unwatch();
    stepB.removeEventListener("click", onStep);
    playB.removeEventListener("click", onPlay);
    resetB.removeEventListener("click", onReset);
  };
}
