// Browser side of the workqueue stepper. The preset's script is run once;
// Back, Step, Play and Reset move through its snapshots.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { frames, script, state, stepText } from "./render";
import { presetKey } from "./model";

const PLAY_MS = 1400;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.wq");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const key = presetKey(figure.dataset.preset);
  const all = frames(key);
  const last = all.length - 1;
  const back = button("back");
  const stepBtn = button("step");
  const play = button("play");
  const reset = button("reset");
  let step = Math.min(last, Number(figure.dataset.step) || 0);
  let timer = 0;
  let visible = true;

  const draw = () => {
    const s = all[step];
    part("step").innerHTML = stepText(s, last);
    part("script").innerHTML = script(all, step);
    part("state").innerHTML = state(s);
    part("event").textContent = s.text;
    play.textContent = timer ? "Pause" : step >= last ? "Replay" : "Play";
    back.disabled = step === 0;
    stepBtn.disabled = step >= last;
    reset.disabled = step === 0;
  };
  const { schedule, cancel } = frameScheduler(draw);
  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
  };
  const tick = () => {
    if (!visible) return;
    step = Math.min(last, step + 1);
    if (step >= last) stop();
    schedule();
  };
  const onPlay = () => {
    if (timer) stop();
    else {
      if (step >= last) step = 0;
      timer = window.setInterval(tick, PLAY_MS);
    }
    schedule();
  };
  const onStep = () => {
    stop();
    step = Math.min(last, step + 1);
    schedule();
  };
  const onBack = () => {
    stop();
    step = Math.max(0, step - 1);
    schedule();
  };
  const onReset = () => {
    stop();
    step = 0;
    schedule();
  };
  play.addEventListener("click", onPlay);
  stepBtn.addEventListener("click", onStep);
  back.addEventListener("click", onBack);
  reset.addEventListener("click", onReset);
  const unwatch = whenVisible(figure, (on) => {
    visible = on;
  });
  enableControls(figure);
  draw();
  return () => {
    stop();
    cancel();
    unwatch();
    play.removeEventListener("click", onPlay);
    stepBtn.removeEventListener("click", onStep);
    back.removeEventListener("click", onBack);
    reset.removeEventListener("click", onReset);
  };
}
