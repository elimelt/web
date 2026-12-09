// Browser side of the sliding-window stepper: step through the run, play it,
// and replay the algorithm on input the reader types.

import { enableControls, frameScheduler, lookup, prefersReducedMotion } from "../../shared/dom";
import { parse, presetRun, run as runWindow, type Run } from "./model";
import { narration, state as stateHtml, stats, stepLabel, track } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.swin");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const { preset } = presetRun(figure.dataset.preset);
  const seq = figure.querySelector<HTMLInputElement>('input[name="seq"]')!;
  const param = figure.querySelector<HTMLInputElement>('input[name="param"]');
  const form = figure.querySelector<HTMLFormElement>("form")!;
  let current: Run = presetRun(preset.id).run;
  let step = 0;
  let timer = 0;

  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
    button("play").textContent = "Play";
    button("play").setAttribute("aria-pressed", "false");
  };

  const draw = () => {
    const last = current.frames.length - 1;
    part("track").innerHTML = track(current, step);
    part("state").innerHTML = stateHtml(current, step);
    part("narration").innerHTML = narration(current, step);
    part("stats").textContent = stats(current, step);
    output("step").value = stepLabel(current, step);
    button("first").disabled = button("prev").disabled = step === 0;
    button("next").disabled = button("last").disabled = step === last;
    button("play").disabled = step === last && !timer;
    button("reset").disabled = seq.value === preset.seq && (!param || param.value === preset.param);
  };

  // Browsers restore typed text on reload and Back, so read the fields first.
  const reparse = () => {
    const parsed = parse(preset.id, seq.value, param ? param.value : "");
    if (!parsed.ok) {
      part("error").textContent = parsed.error;
      button("reset").disabled = false;
      return;
    }
    part("error").textContent = "";
    stop();
    current = runWindow(preset.id, parsed.items, parsed.k, parsed.t);
    step = 0;
    draw();
  };
  const scheduled = frameScheduler(reparse);

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const last = current.frames.length - 1;
    switch (b.name) {
      case "first":
        stop();
        step = 0;
        break;
      case "prev":
        stop();
        step = Math.max(0, step - 1);
        break;
      case "next":
        stop();
        step = Math.min(last, step + 1);
        break;
      case "last":
        stop();
        step = last;
        break;
      case "play":
        if (timer) {
          stop();
          break;
        }
        if (step === last) step = 0;
        b.textContent = "Pause";
        b.setAttribute("aria-pressed", "true");
        timer = window.setInterval(
          () => {
            if (step < current.frames.length - 1) step += 1;
            if (step >= current.frames.length - 1) stop();
            draw();
          },
          prefersReducedMotion() ? 1600 : 900,
        );
        break;
      case "reset":
        seq.value = preset.seq;
        if (param) param.value = preset.param;
        reparse();
        return;
      default:
        return;
    }
    draw();
  };
  const onSubmit = (e: Event) => e.preventDefault();

  figure.addEventListener("click", onClick);
  figure.addEventListener("input", scheduled.schedule);
  form.addEventListener("submit", onSubmit);
  enableControls(figure);
  reparse();
  draw();
  return () => {
    stop();
    scheduled.cancel();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", scheduled.schedule);
    form.removeEventListener("submit", onSubmit);
  };
}
