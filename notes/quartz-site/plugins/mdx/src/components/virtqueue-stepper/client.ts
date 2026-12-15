// Browser side of the virtqueue stepper. The whole run (MAX_TICKS ticks) is
// simulated once per setting; Step, Play and Reset move through it, and a
// change of mode or batch size swaps in that setting's run at the same tick.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { MAX_TICKS } from "./model";
import { actors, counts, eventText, frames, rings, tickText, timeline, type View } from "./render";

const PLAY_MS = 280;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.vq");
  if (!figure) return () => {};
  const { part, input, output, button } = lookup(figure);
  const slider = input("batch");
  const modes = [...figure.querySelectorAll<HTMLButtonElement>('button[name="mode"]')];
  const play = button("play");
  const stepBtn = button("step");
  const reset = button("reset");
  const v: View = { eventIdx: figure.dataset.ei === "true", batch: Number(figure.dataset.batch) || 1 };
  let tick = Number(figure.dataset.tick) || 0;
  let timer = 0;
  let visible = true;

  const draw = () => {
    v.batch = Math.min(8, Math.max(1, Number(slider.value) || 1));
    const all = frames(v);
    const s = all[tick];
    output("batch-out").value = String(v.batch);
    for (const b of modes) b.setAttribute("aria-pressed", String((b.value === "on") === v.eventIdx));
    part("tick").innerHTML = tickText(tick);
    part("rings").innerHTML = rings(s, v.eventIdx);
    part("actors").innerHTML = actors(s);
    part("counts").innerHTML = counts(s);
    part("timeline").innerHTML = timeline(all, tick);
    part("event").textContent = eventText(s);
    play.textContent = timer ? "Pause" : tick >= MAX_TICKS ? "Replay" : "Play";
    stepBtn.disabled = tick >= MAX_TICKS;
    reset.disabled = tick === 0;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
  };
  const advance = () => {
    if (!visible) return;
    tick = Math.min(MAX_TICKS, tick + 1);
    if (tick >= MAX_TICKS) stop();
    schedule();
  };
  const onPlay = () => {
    if (timer) {
      stop();
    } else {
      if (tick >= MAX_TICKS) tick = 0;
      timer = window.setInterval(advance, PLAY_MS);
    }
    schedule();
  };
  const onStep = () => {
    stop();
    tick = Math.min(MAX_TICKS, tick + 1);
    schedule();
  };
  const onReset = () => {
    stop();
    tick = 0;
    schedule();
  };
  const onMode = (e: Event) => {
    const b = e.currentTarget as HTMLButtonElement;
    v.eventIdx = b.value === "on";
    schedule();
  };

  play.addEventListener("click", onPlay);
  stepBtn.addEventListener("click", onStep);
  reset.addEventListener("click", onReset);
  slider.addEventListener("input", schedule);
  for (const b of modes) b.addEventListener("click", onMode);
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
    reset.removeEventListener("click", onReset);
    slider.removeEventListener("input", schedule);
    for (const b of modes) b.removeEventListener("click", onMode);
  };
}
